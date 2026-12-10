// Função da Vercel: recebe todas as chamadas /api/* (ver vercel.json).

import { app } from "../src/backend/app.js";

const handler = (request: Request) => app.fetch(request);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
