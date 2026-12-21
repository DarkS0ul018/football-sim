import java.nio.file.*;
import java.security.*;
import java.util.Base64;
import java.util.HexFormat;
import static java.nio.charset.StandardCharsets.UTF_8;

// Sign only canonical release metadata. The private key never leaves the build host.
class SignRelease {
    static String digest(String file) throws Exception {
        byte[] bytes = Files.readAllBytes(Path.of("downloads", file));
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    public static void main(String[] args) throws Exception {
        int version = Integer.parseInt(args[0]);
        char[] password = System.getenv("FOOTBALL_STORE_PASSWORD").toCharArray();
        KeyStore keys = KeyStore.getInstance(Path.of(args[1]).toFile(), password);
        String apk = digest("FootballSimPro.apk");
        String msi = digest("FootballSimPro-Setup.msi");
        Signature signer = Signature.getInstance("SHA256withRSA");
        signer.initSign((PrivateKey)keys.getKey("football", password));
        signer.update(("FootballSimPro/v1\n"+version+"\n"+apk+"\n"+msi).getBytes(UTF_8));
        String signature = Base64.getEncoder().encodeToString(signer.sign());
        String json = "{\"version\":"+version+",\"apk\":\""+apk+"\",\"msi\":\""+msi+"\",\"signature\":\""+signature+"\"}\n";
        Files.writeString(Path.of("downloads/release.json"), json, UTF_8);
    }
}
