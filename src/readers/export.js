// Lecture commune aux exports ChatGPT et claude.ai : un conversations.json entier, ou une phrase qui dit quoi faire.
import { readFile, stat } from 'node:fs/promises';

const bad = (message) => Object.assign(new Error(message), { status: 400 });

export async function readConversations(path, service, isOne) {
  let data;
  try { data = JSON.parse(await readFile(path, 'utf8')); } catch (e) {
    // Une chaîne de Node s'arrête vers 512 Mo, et l'export tient en une seule.
    if (e instanceof RangeError || ['ERR_STRING_TOO_LONG', 'ERR_FS_FILE_TOO_LARGE'].includes(e.code)) throw bad(`Export trop gros : ${Math.round((await stat(path)).size / 1e6)} Mo, et Maxxed lit des fichiers de 500 Mo au plus.`);
    throw e instanceof SyntaxError ? bad('conversations.json est incomplet ou abîmé. Télécharge l’export à nouveau.') : e;
  }
  const list = Array.isArray(data) ? data : data?.conversations;
  if (!Array.isArray(list) || (list.length && !list.some((c) => c && isOne(c)))) throw bad(`Ce fichier ne ressemble pas à un export ${service}.`);
  return list;
}
