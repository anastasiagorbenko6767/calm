// Запускает ngrok (CLI) и, как только туннель готов, печатает:
// — публичный HTTPS-адрес;
// — строку для .env.production (VITE_API_BASE=...);
// — что дописать в server/.env (COOKIE_SECURE / CORS_ORIGINS);
// — готовую команду для сборки Android (npm run android:build).
//
// Требование: установлен ngrok CLI (https://ngrok.com/download) и один раз
// выполнен `ngrok config add-authtoken ВАШ_ТОКЕН` (аккаунт на ngrok.com бесплатный).

import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import fs from "node:fs/promises";
import path from "node:path";

const PORT = Number(process.env.TUNNEL_PORT || 3001);
// Если у вас есть бесплатный dev-домен в кабинете ngrok, пропишите его в
// переменную NGROK_DOMAIN — тогда адрес туннеля будет постоянный и
// APK не придётся пересобирать после каждого перезапуска.
const DOMAIN = process.env.NGROK_DOMAIN || "";
const NGROK_API = "http://127.0.0.1:4040/api/tunnels";

function banner(url) {
  const bar = "─".repeat(66);
  return `
${bar}
  ngrok готов: ${url}
${bar}

  1. Пропишите в .env.production (рядом с package.json):
       VITE_API_BASE=${url}

  2. Пропишите в .env (SERVER — рядом с package.json; создайте из .env.example):
       COOKIE_SECURE=1
       CORS_ORIGINS=https://localhost,capacitor://localhost

  3. Перезапустите сервер, чтобы он подхватил новые переменные:
       npm run server

  4. В другом окне соберите APK:
       npm run android:build
       npm run android:open     (откроет Android Studio)
     или сразу:
       npm run android:run      (запуск на подключённом устройстве)

  Пока это окно не закрыто, адрес ${url} живёт.
${bar}
`;
}

async function findTunnel() {
  try {
    const res = await fetch(NGROK_API, { signal: AbortSignal.timeout(1000) });
    if (!res.ok) return null;
    const { tunnels = [] } = await res.json();
    return tunnels.find((t) => {
      if (!t.public_url?.startsWith("https://")) return false;
      try {
        const upstream = new URL(t.config?.addr);
        const publicUrl = new URL(t.public_url);
        return ["localhost", "127.0.0.1", "[::1]"].includes(upstream.hostname)
          && Number(upstream.port) === PORT
          && (!DOMAIN || publicUrl.hostname === DOMAIN);
      } catch {
        return false;
      }
    })?.public_url || null;
  } catch {
    return null;
  }
}

async function waitForNgrok(child) {
  for (let i = 0; i < 40; i++) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error("ngrok завершился до открытия туннеля. Причина указана в выводе выше.");
    }
    const url = await findTunnel();
    if (url) return url;
    await sleep(500);
  }
  throw new Error("За 20 секунд локальный API ngrok на порту 4040 не вернул HTTPS-туннель. Проверьте вывод выше.");
}

async function main() {
  const existing = await findTunnel();
  if (existing) {
    console.log(`Использую уже запущенный туннель: ${existing}`);
    await updateEnv(existing);
    console.log("Оставьте открытым окно, в котором запущен ngrok.");
    return;
  }

  const args = ["http", String(PORT), "--log=stdout"];
  if (DOMAIN) args.push(`--url=${DOMAIN}`);
  console.log(`→ Запускаю: ngrok ${args.join(" ")}`);
  const child = spawn("ngrok", args, {
    stdio: ["ignore", "inherit", "inherit"],
    shell: process.platform === "win32",
  });

  child.on("error", (err) => {
    console.error("\nНе получилось запустить ngrok:", err.message);
    console.error("Установите ngrok CLI с https://ngrok.com/download и выполните:");
    console.error("  ngrok config add-authtoken ВАШ_ТОКЕН_С_САЙТА_NGROK\n");
    process.exit(1);
  });

  const url = await waitForNgrok(child);
  console.log(banner(url));
  await updateEnv(url);

  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));
}

async function updateEnv(url) {
  // Удобство: сразу перезаписываем .env.production с правильным значением.
  const envPath = path.resolve(".env.production");
  const line = `VITE_API_BASE=${url}\n`;
  try {
    let current = "";
    try { current = await fs.readFile(envPath, "utf8"); } catch {}
    const next = current.includes("VITE_API_BASE=")
      ? current.replace(/VITE_API_BASE=.*\n?/g, line)
      : current + (current.endsWith("\n") || !current ? "" : "\n") + line;
    await fs.writeFile(envPath, next);
    console.log(`.env.production обновлён автоматически: ${envPath}`);
  } catch (e) {
    console.warn(".env.production не записан автоматически:", e.message);
  }

}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
