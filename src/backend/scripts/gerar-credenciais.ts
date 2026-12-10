// npm run credenciais — gera hash da senha, segredo do autenticador e segredos de sessão/cron.

import { randomBytes } from "node:crypto";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import bcrypt from "bcryptjs";
import { generateSecret, generateURI } from "otplib";

const rl = createInterface({ input: stdin, output: stdout });
const email = (await rl.question("E-mail de acesso: ")).trim().toLowerCase();
const password = await rl.question("Senha (mín. 12 caracteres): ");
rl.close();

if (password.length < 12) {
  console.error("Senha muito curta.");
  process.exit(1);
}

const totpSecret = generateSecret();

console.log(`
Copie para o src/backend/.env e para as variáveis de ambiente da Vercel
(na Vercel, cole o hash sem as aspas):

APP_EMAIL=${email}
APP_PASSWORD_HASH='${await bcrypt.hash(password, 12)}'
APP_TOTP_SECRET=${totpSecret}
SESSION_SECRET=${randomBytes(32).toString("base64url")}
CRON_SECRET=${randomBytes(32).toString("base64url")}

No app autenticador (Google Authenticator, Authy...), adicione manualmente a chave:
  ${totpSecret}
ou gere um QR code com este link:
  ${generateURI({ issuer: "Meu Financeiro", label: email, secret: totpSecret })}
`);
