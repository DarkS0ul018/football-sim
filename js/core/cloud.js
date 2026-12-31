// Слоты, карьера и отдельный индекс хронологии мира в личном репозитории.
const GameCloud = (() => {
    const file = 'contents/football-sim/progress.bin';
    const encoder = new TextEncoder();
    const profileKeys = [CAREER_KEY, NATION_CAREER_KEY];
    const fail = message => { throw new Error(message); };
    const encode = bytes => {
        let out = '';
        for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return btoa(out);
    };
    const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
    const hash = async text => encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
    const validId = id => /^[a-zA-Z0-9_-]{1,100}$/.test(id);

    async function derive(password, salt) {
        const input = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:600000, hash:'SHA-256'}, input,
            {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
    }
    // Заголовок FS1, флаг сжатия, соль и одноразовый IV. Заголовок тоже аутентифицируется.
    async function seal(records, config) {
        const header = new Uint8Array(32);
        header.set([70,83,1, Number(typeof CompressionStream !== 'undefined')]);
        header.set(config.salt, 4);
        const iv = crypto.getRandomValues(header.subarray(20));
        const raw = new Blob([JSON.stringify(records)]);
        const clear = header[3] ? await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
            : await raw.arrayBuffer();
        const cipher = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:header}, config.key, clear);
        return new Uint8Array(await new Blob([header, cipher]).arrayBuffer());
    }
    async function unseal(bytes, config, world=false) {
        if (bytes.length < 48 || bytes[0] !== 70 || bytes[1] !== 83 || bytes[2] !== 1 || bytes[3] > 1)
            fail('Неизвестный формат облачного сохранения.');
        const header = bytes.subarray(0,32);
        let clear;
        try {
            clear = await crypto.subtle.decrypt({name:'AES-GCM', iv:header.subarray(20), additionalData:header}, config.key, bytes.subarray(32));
        } catch { fail('Пароль не подходит или облачный файл повреждён. Данные не заменены.'); }
        if (header[3]) {
            if (typeof DecompressionStream === 'undefined') fail('Для сжатого сохранения обновите браузер.');
            clear = await new Response(new Blob([clear]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        }
        const records = JSON.parse(new TextDecoder().decode(clear));
        if (!records || Array.isArray(records) || typeof records !== 'object') fail('Повреждён список сохранений.');
        if(!world)for (const [k,v] of Object.entries(records)) validate(k,v);
        return records;
    }
    function validate(k,v) {
        const slot = k.startsWith(SLOT_PREFIX) && validId(k.slice(SLOT_PREFIX.length));
        if (!slot && !profileKeys.includes(k)) fail('Неизвестное поле сохранения.');
        if (v === null) return; // явная отметка удаления
        if (!Number.isSafeInteger(v?.at) || typeof v.data !== 'string') fail('Повреждена запись.');
        const d = JSON.parse(v.data);
        if (slot) {
            const t = d?.tournament;
            if ((!t && !d?.series) || (d.series && d.series.id !== k.slice(SLOT_PREFIX.length)) ||
                (t && (t.version !== SAVE_VERSION || !t.settings || !t.teams?.length || !t.squads ||
                    !t.playerStats || !Array.isArray(t.matches)))) fail('Несовместимая версия турнира.');
            describeSlot(d);
        } else if (!Array.isArray(d?.[k === CAREER_KEY ? 'seasons' : 'tournaments'])) fail('Повреждена карьера.');
    }

    async function api(config, path, body) {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 45000);
        try {
            const response = await fetch('https://api.github.com/repos/' + config.repo + path, {
                method: body ? 'PUT' : 'GET', cache:'no-store', credentials:'omit', redirect:'error', signal:abort.signal,
                headers: { Authorization:'Bearer ' + config.token, Accept: !body && path.startsWith('/contents/')
                    ? 'application/vnd.github.object+json' : 'application/vnd.github+json',
                    ...(body ? {'Content-Type':'application/json'} : {}) },
                body: body && JSON.stringify(body)
            });
            if (response.status === 404 && path.startsWith('/contents/') && !body) return null;
            if ([401,403,404].includes(response.status)) fail('Проверьте адрес, срок действия ключа и право Contents на чтение и запись.');
            if (response.status === 409 || response.status === 422) fail('Облако изменилось. Повторите синхронизацию.');
            if (!response.ok) fail('GitHub временно недоступен (' + response.status + ').');
            return await response.json();
        } finally { clearTimeout(timer); }
    }

    async function readRemote(config, password) {
        const repo = await api(config, '');
        if (repo.private !== true || repo.full_name?.toLowerCase() !== config.repo) fail('Нужен отдельный закрытый репозиторий.');
        const item = await api(config, '/' + file);
        if (item && (!item.sha || item.type !== 'file' || item.size > 20000000)) fail('Облачный файл повреждён или слишком велик.');
        const blob = item && (item.encoding === 'base64' ? item : await api(config, '/git/blobs/' + item.sha));
        const bytes = blob && decode(blob.content);
        if (password) {
            config.salt = bytes ? bytes.slice(4,20) : crypto.getRandomValues(new Uint8Array(16));
            config.key = await derive(password, config.salt);
        }
        if (bytes && encode(bytes.slice(4,20)) !== encode(config.salt)) fail('Облачный ключ изменился. Подключитесь заново.');
        return { records: bytes ? await unseal(bytes, config) : {}, sha: item?.sha };
    }

    // Сезоны шифруются по отдельности. Индекс публикуется последним и указывает
    // на конкретные версии файлов, поэтому прерванная отправка не дробит историю.
    const worldFile='/contents/football-sim/world.bin';
    async function readBytes(account,item){
        if(!item||!item.sha||item.size>20000000)fail('Повреждён файл футбольного мира.');
        const blob=item.encoding==='base64'?item:await api(account,'/git/blobs/'+item.sha);
        return decode(blob.content);
    }
    const canPullWorld=()=>safe()&&!$('world-dialog').open&&!WorldCentre.busy;
    async function exchangeWorld(account,choice){
        const key='footballSimPro.worldBase.'+account.repo;
        const saved=localStorage.getItem(key)||'';
        const item=await api(account,worldFile);
        const manifest=item?await unseal(await readBytes(account,item),account,true):{years:[]};
        const years=manifest.years;
        if(!Array.isArray(years)||years.some((e,i)=>e.year!==2026+i||!e.tag||!/^[a-f0-9]{40,64}$/.test(e.sha)))fail('Повреждён индекс футбольного мира.');
        const remote=years.at(-1)?.tag||'',local=await WorldStore.head();
        if(local===remote){
            if(local)localStorage.setItem(key,local);
            if(conflict?.world)conflict=null;
            return local?' · мир '+FootballWorld.season(years.at(-1).year):'';
        }
        if(!remote&&saved)fail('Не найден облачный архив мира. Локальный прогресс сохранён.');
        if(choice&&(conflict?.local!==local||conflict?.sha!==item?.sha)){
            conflict=null;
            fail('Мир изменился. Повторите сверку.');
        }
        if(local&&remote&&local!==saved&&remote!==saved&&!choice){
            conflict={world:true,sha:item.sha,local};
            const list=await WorldStore.read('getAllKeys');
            const last=await WorldStore.read('get',list.at(-1));
            const label=s=>FootballWorld.season(s.year)+' · '+s.week+' нед.';
            setText('cloud-diff','Футбольный мир. Здесь '+label(last)+', в облаке '+label(years.at(-1))+'. Выбор заменит всю хронологию мира. Сохраните местную копию перед заменой.');
            show('Мир продолжили на двух устройствах. Выберите хронологию.');
            return null;
        }
        if(choice==='cloud'||!choice&&(!local||local===saved)){
            if(!canPullWorld())return ' · закройте мир для загрузки';
            const list=[];
            for(const e of years){
                let s=await WorldStore.read('get',e.year);
                if(WorldStore.stamp(s)!==e.tag){
                    const blob=await api(account,'/git/blobs/'+e.sha);
                    const record=await unseal(decode(blob.content),account,true);
                    s=WorldStore.parse(record.season,e.year);
                    if(WorldStore.stamp(s)!==e.tag)fail('Сезон не совпал с индексом мира.');
                }
                list.push(s);
            }
            if(!canPullWorld())return ' · получение мира отложено';
            await WorldStore.write(list,local,true);
            localStorage.setItem(key,remote);
        }else{
            const next=[];
            for(const year of await WorldStore.read('getAllKeys')){
                const season=await WorldStore.read('get',year);
                const tag=WorldStore.stamp(season);
                const previous=years.find(t=>t.year===year);
                if(previous?.tag===tag){next.push(previous);continue;}
                const path='/contents/football-sim/world/'+year+'.bin';
                const old=await api(account,path);
                const content=encode(await seal({season:JSON.stringify(season)},account));
                const updated=await api(account,path,{message:'Football Sim • season '+year,content,sha:old?.sha});
                next.push({year,tag,week:season.week,sha:updated.content.sha});
            }
            if(!local||next.at(-1)?.tag!==local||await WorldStore.head()!==local){
                schedule();return ' · мир изменился, повторяем сверку';
            }
            const content=encode(await seal({years:next},account));
            await api(account,worldFile,{message:'Football Sim • world',content,sha:item?.sha});
            localStorage.setItem(key,local);
        }
        conflict=null;
        return ' · мир синхронизирован';
    }
    function snapshot() {
        const result = {};
        // Повреждённый индекс нельзя трактовать как намеренное удаление всех турниров.
        const index = JSON.parse(localStorage.getItem(SLOTS_KEY) ?? '[]');
        if (!Array.isArray(index)) fail('Проверьте локальный список сохранений.');
        for (const {id,savedAt} of index) {
            const key = SLOT_PREFIX + id;
            if (Object.hasOwn(result,key)) fail('Повторяющийся слот в списке сохранений.');
            result[key] = {at:savedAt, data:localStorage.getItem(key)};
            validate(key, result[key]);
        }
        for (const key of profileKeys) {
            const data = localStorage.getItem(key);
            if (data) { result[key] = {at:0, data}; validate(key, result[key]); }
        }
        return result;
    }
    async function fingerprints(records) {
        return Object.fromEntries(await Promise.all(Object.entries(records).map(async ([k,v]) => [k, v ? await hash(v.data) : null])));
    }
    // Общее состояние после последнего обмена, а не часы устройств, определяет направление изменений.
    async function merge(local, remote, base, choice) {
        const a = await fingerprints(local), b = await fingerprints(remote);
        const records = {}, conflicts = [];
        for (const k of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(base)])) {
            const left = a[k] ?? null, right = b[k] ?? null, before = base[k] ?? null;
            if (left === right) records[k] = local[k] ?? null;
            else if (left === before) records[k] = remote[k] ?? null;
            else if (right === before) records[k] = local[k] ?? null;
            else {
                conflicts.push(k);
                records[k] = (choice === 'cloud' ? remote[k] : local[k]) ?? null;
            }
        }
        const changes = source => Object.keys(records).some(k => records[k]?.data !== source[k]?.data);
        return {records, conflicts, pull:changes(local), push:changes(remote)};
    }
    function apply(records) {
        const data = collectBackupData(), list = [];
        for (const [k,v] of Object.entries(records)) {
            validate(k,v);
            if (!v) { delete data[k]; continue; }
            data[k] = v.data;
            if (k.startsWith(SLOT_PREFIX)) {
                const slot = JSON.parse(v.data);
                list.push({id:k.slice(SLOT_PREFIX.length),savedAt:v.at,...describeSlot(slot),
                    series:!!slot.series,fixture:slot.tournament?.fixture,career:slot.tournament?.settings?.gameMode==='career'});
            }
        }
        data[SLOTS_KEY] = JSON.stringify(list.sort((a,b) => b.savedAt - a.savedAt));
        if (!replaceBackupData(data)) fail('Недостаточно места. Локальные данные сохранены.');
    }

    // Невыгружаемый ключ Web Crypto хранится только на выбранном личном устройстве.
    function device(action, value) {
        return new Promise((resolve,reject) => {
            const req = indexedDB.open('football-sim-device',1);
            req.onupgradeneeded = () => req.result.createObjectStore('connection');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
                const db = req.result;
                const tx = db.transaction('connection',action === 'get' ? 'readonly' : 'readwrite');
                const store = tx.objectStore('connection');
                const op = action === 'put' ? store.put(value,'sync') : store[action]('sync');
                tx.oncomplete = () => { db.close(); resolve(op.result); };
                tx.onabort = () => { db.close(); reject(tx.error); };
            };
        });
    }

    let config, busy = false, timer, conflict, queued, status = 'Не подключено';
    function show(message) {
        if (message) status = message;
        setText('cloud-status', status);
        $('cloud-setup').hidden = !!config;
        $('cloud-account').hidden = !config;
        setText('cloud-repo', config?.repo || '');
        $('cloud-conflict').hidden = !conflict;
        $('app-cloud').querySelectorAll('button').forEach(button => button.disabled = busy);
        $('btn-install').classList.toggle('needs-attention', !!conflict);
    }
    function schedule(delay = 2000) {
        clearTimeout(timer);
        if (config && !conflict) timer = setTimeout(() => sync(),delay);
    }
    const safe = () => !matchInProgress && screens.home.classList.contains('active');
    async function exchange(account, password, choice) {
        const worldChoice=conflict?.world?choice:null;
        if(worldChoice)choice=null;
        const baseKey = 'footballSimPro.syncBase.' + account.repo;
        const saved = JSON.parse(localStorage.getItem(baseKey) || '{}');
        const {records:remote, sha} = await readRemote(account,password);
        if (!sha && saved.sha) fail('Файл в облаке отсутствует. Проверьте репозиторий. Локальные данные сохранены.');
        const local = snapshot();
        const unchanged = () => JSON.stringify(local) === JSON.stringify(snapshot());
        const plan = await merge(local, remote, saved.base || {}, choice);
        if (password) {
            if (account.remember) await device('put',account);
            config = account;
            $('sync-token').value = $('sync-password').value = '';
        }
        if (choice && (conflict?.sha !== sha || conflict?.local !== JSON.stringify(local))) {
            conflict = null;
            fail('Сохранения изменились. Сначала повторите проверку.');
        }
        if (plan.conflicts.length && !choice) {
            conflict = {sha, local:JSON.stringify(local)};
            const names = plan.conflicts.map(k => k === CAREER_KEY ? 'Карьера клуба' : k === NATION_CAREER_KEY ? 'Карьера сборной'
                : describeSlot(JSON.parse((local[k] || remote[k]).data)).title);
            setText('cloud-diff', names.join(' · '));
            return show('Есть изменения на обоих устройствах. Выберите версию в приложении.');
        }
        if (plan.pull && !safe()) return show('Для получения сохранений вернитесь в главное меню.');
        const base = await fingerprints(plan.records);
        let current = sha;
        if (!unchanged()) { schedule(); return show('Прогресс изменился, повторяем проверку…'); }
        if (plan.push || !sha) {
            const content = encode(await seal(plan.records,account));
            if (choice && !unchanged()) {
                conflict = null;
                fail('Прогресс изменился. Повторите проверку.');
            }
            const response = await api(account,'/' + file,{message:'Football Sim • progress',content,sha});
            current = response.content.sha;
        }
        if (plan.pull) {
            if (!safe() || !unchanged()) { schedule(); return show('Загрузка отложена до возвращения в меню.'); }
            apply(plan.records);
            // Не позволяем старой копии открытого турнира затереть загруженную через кнопку «Турнир».
            if (currentSlotId && local[SLOT_PREFIX + currentSlotId]?.data !== plan.records[SLOT_PREFIX + currentSlotId]?.data)
                currentSlotId = null;
            renderHome();
            renderResumeCard();
            renderMobileNav();
        }
        localStorage.setItem(baseKey, JSON.stringify({sha:current,base}));
        if(!worldChoice)conflict=null;
        const worldStatus=await exchangeWorld(account,worldChoice);
        if(worldStatus===null)return;
        const last = new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
        show('Синхронизировано в ' + last + ' · сохранений ' + readSlotIndex().length + worldStatus);
    }
    async function sync(choice, account = config, password) {
        if (!account || (conflict && !choice)) return;
        if (busy) { queued = true; return; }
        if (!navigator.onLine) return show('Нет сети. После подключения обмен возобновится.');
        if (matchInProgress) return show('Синхронизация после матча');
        busy = true;
        show('Сверяем сохранения…');
        try {
            const run = () => exchange(account,password,choice);
            if (navigator.locks) await navigator.locks.request('football-sim-sync',run);
            else await run();
        } catch (e) {
            show(e.name === 'Error' ? e.message : 'Не удалось синхронизировать. Проверьте сеть и свободное место.');
        } finally {
            busy = false;
            if (queued) { queued = false; schedule(); }
            show();
        }
    }
    async function init() {
        $('cloud-setup').onsubmit = e => {
            e.preventDefault();
            const repo = $('sync-repo').value.trim().toLowerCase();
            const token = $('sync-token').value.trim();
            if (!/^[a-z0-9-]+\/[a-z0-9_-][a-z0-9_.-]*$/.test(repo) || !token.startsWith('github_pat_'))
                return show('Укажите владельца/репозиторий и отдельный fine-grained ключ GitHub.');
            sync(null,{repo,token,remember:$('sync-remember').checked},$('sync-password').value);
        };
        $('cloud-run').onclick = () => { conflict = null; sync(); };
        $('cloud-stop').onclick = async () => {
            if (busy) return;
            clearTimeout(timer);
            if (config?.remember) {
                try { await device('delete'); } catch { return show('Не удалось удалить подключение на устройстве.'); }
            }
            config = conflict = null;
            $('cloud-setup').reset();
            show('Отключено. Сохранения оставлены на устройстве и в облаке.');
        };
        $('cloud-export').onclick = () => conflict?.world ? WorldStore.backup().catch(e=>show(e.message)) : exportAllData();
        for (const button of document.querySelectorAll('[data-resolve]')) button.onclick = async () => {
            const side = button.dataset.resolve;
            if (await askConfirm('Заменить конфликтующие записи ' + (side === 'local' ? 'в облаке версиями с этого устройства?' : 'на этом устройстве облачными версиями?'))) sync(side);
        };
        if (!isSecureContext || !crypto.subtle) {
            $('cloud-setup').hidden = true;
            return setText('cloud-status','Откройте игру по HTTPS для подключения.');
        }
        try { config = await device('get'); } catch { /* можно подключиться на сеанс */ }
        if (config) { show('Проверяем подключение…'); schedule(100); }
        window.addEventListener('football-save', () => schedule());
        window.addEventListener('online', () => schedule(200));
        window.addEventListener('offline', () => { if (config) show('Нет сети. Сохранения остаются на устройстве.'); });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) schedule(300);
            else if (config && navigator.onLine && !busy && !conflict && !matchInProgress) sync();
        });
        setInterval(() => { if (config && !document.hidden && safe() && !conflict && navigator.onLine) sync(); }, 120000);
    }
    return {init, schedule, get busy() { return busy; }};
})();
