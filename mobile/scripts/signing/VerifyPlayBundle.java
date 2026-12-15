import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.jar.JarFile;

/** Verify each payload entry against the registered upload certificate, including on restore. */
class VerifyPlayBundle {
    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("Expected AAB and public certificate fingerprint file");
        String expected = Files.readString(Path.of(args[1])).strip();
        if (!expected.matches("[0-9a-f]{64}")) throw new SecurityException("Invalid Play certificate pin");
        var digest = MessageDigest.getInstance("SHA-256");
        var names = new HashSet<String>();
        try (var jar = new JarFile(args[0], true)) {
            var entries = jar.entries();
            while (entries.hasMoreElements()) {
                var entry = entries.nextElement();
                var name = entry.getName();
                if (!names.add(name)) throw new SecurityException("Duplicate entry");
                if (entry.isDirectory() || name.matches("(?i)META-INF/(MANIFEST[.]MF|[^/]+[.](SF|RSA|DSA|EC))")) continue;
                // JarVerifier attaches signers only after the entry has been read to EOF.
                try (var stream = jar.getInputStream(entry)) {
                    stream.transferTo(OutputStream.nullOutputStream());
                }
                var signers = entry.getCodeSigners();
                if (signers == null || signers.length != 1) throw new SecurityException("Unsigned or multiply signed entry");
                var cert = (X509Certificate) signers[0].getSignerCertPath().getCertificates().get(0);
                cert.checkValidity();
                var actual = HexFormat.of().formatHex(digest.digest(cert.getEncoded()));
                if (!actual.equals(expected)) throw new SecurityException("Unexpected AAB signer");
            }
            if (!names.contains("base/manifest/AndroidManifest.xml") ||
                !names.contains("base/assets/public/build-info.json")) throw new SecurityException("Incomplete Android bundle");
        }
        System.out.println("Verified Play upload certificate SHA-256 " + expected);
    }
}
