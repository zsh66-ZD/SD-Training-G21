import 'reflect-metadata';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app';

const PORT = Number(process.env.PORT ?? 3000);
const DB_PATH = process.env.DB_PATH ?? 'data/app.db';

mkdirSync(resolve(DB_PATH, '..'), { recursive: true });
const app = await createApp(DB_PATH, { seats: ['S1', 'S2', 'S3'] });

app.get('/', async (_req, reply) => {
  const html = readFileSync(resolve('public/index.html'), 'utf8');
  return reply.type('text/html; charset=utf-8').send(html);
});

await app.listen({ port: PORT, host: '127.0.0.1' });
console.log(`图书馆自习座位预约系统已启动：http://localhost:${PORT}`);
console.log('学生身份：x-user-id: A（或 B）、x-role: student；管理员：x-user-id: admin、x-role: admin');
