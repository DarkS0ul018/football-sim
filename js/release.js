// Публичный ключ выпуска. Проверяем подпись до передачи контрольной суммы загрузчику.
async function verifyGameRelease({ version, apk, msi, signature }) {
    if (!Number.isSafeInteger(version) || version < 1 ||
        ![apk, msi].every(h => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h)) ||
        typeof signature !== 'string' || signature.length !== 512) return false;
    const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const alg = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'};
    const key = await crypto.subtle.importKey('spki', bytes('MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA4p/dq3G3lMQFZ8dR7LQy7dq7XxaQbmnkBk2vnpBtiH9sVgjhWDl2DTH1eov2xQoWk8HgOwNZ51+SnZxKQGcoQ8KsM6UFEOYqfxT1Un2sFNPLF5vhfB6zOl3GuAAsVcbxuOJQyDbfZp+SoRb1RVcv52VEk+ROtREkTFusKtCbty6MmRPajjPiDYV1dpGlwhoUbydS8s8tKooRWDqGewGfjKteCn1DyFaai3d6XSefBGzx6/3cBt082MNIkODZOvaCty0IqHRXTjZ6PfB2k99WCwz93X0OwKvOApILJhQtOzlJWN9e0c7y/8dl7MyobXiaU4LjN8Tid1oGbS9tbStnWfeXNVNPkJqXGXh0md0scxnLcVgnPMHQUVH22KMW5ZQmL3TLvpYhV5l/wiLyZ5qF2SdxC1TD8puLcyenJGWgJnRcyFGq0JiPEgDt1l++pVENlapmXXfFgMsBR96WE6a1RF2A8NuQ8Ci2O7eec2DdPDJNGueQjoTI+j+76B06oY1FAgMBAAE='), alg, false, ['verify']);
    const message = new TextEncoder().encode(['FootballSimPro/v1',version,apk,msi].join('\n'));
    return crypto.subtle.verify(alg, key, bytes(signature), message);
}
