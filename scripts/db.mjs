// Yerel veritabanı komutları. Tek kaynak kökteki schema.sql'dir; Supabase CLI'nin beklediği migration dosyası
// her çalıştırmada ondan kopyalanır (supabase/migrations git'e girmez).
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv[2] ?? "start";
const envFile = join(root, ".env.development.local");

function supabase(args, options = {}) {
  return spawnSync("npx", ["--yes", "supabase@3", ...args], { cwd: root, shell: process.platform === "win32", encoding: "utf8", stdio: "inherit", ...options });
}
function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

if (!["start", "reset", "stop"].includes(command)) fail("Kullanım: node scripts/db.mjs start | reset | stop");
if (spawnSync("docker", ["info"], { stdio: "ignore", shell: process.platform === "win32" }).status !== 0) {
  fail("Docker çalışmıyor. Docker Desktop'ı kurun veya açın, sonra komutu yeniden çalıştırın: https://www.docker.com/products/docker-desktop");
}
if (command === "stop") process.exit(supabase(["stop"]).status ?? 1);

mkdirSync(join(root, "supabase", "migrations"), { recursive: true });
copyFileSync(join(root, "schema.sql"), join(root, "supabase", "migrations", "20261227000000_schema.sql"));

if (supabase([command === "reset" ? "db" : "start", ...(command === "reset" ? ["reset"] : [])]).status !== 0) {
  fail("Yerel veritabanı başlatılamadı. Yukarıdaki hataya bakın.");
}

// .env.development.local, .env.local'den önceliklidir ve yalnızca `npm run dev` sırasında okunur.
const status = supabase(["status", "-o", "env"], { stdio: ["ignore", "pipe", "ignore"] }).stdout ?? "";
const read = (name) => new RegExp(`^${name}="?([^"\\r\\n]+)`, "m").exec(status)?.[1];
const url = read("API_URL");
const key = read("ANON_KEY");
if (!url || !key) fail("Yerel adres okunamadı. `npx supabase@3 status` çıktısındaki değerleri .env.development.local dosyasına yazın.");
if (!existsSync(envFile)) console.log("\n.env.development.local oluşturuldu.");
writeFileSync(envFile, `# scripts/db.mjs yazar. Silerseniz uygulama .env.local'deki veritabanına bağlanır.\nNEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${key}\nMFA_ENFORCED=false\n`);
console.log("\nHazır. `npm run dev` ile uygulamayı açın. Deneme hesapları README.md içindedir; veritabanı ekranı: http://127.0.0.1:54323");
