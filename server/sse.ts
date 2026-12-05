import type {Response} from 'express';

const staffClients = new Set<Response>();
const tableClients = new Map<string, Set<Response>>();

function writeEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function subscribeStaff(res: Response): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  writeEvent(res, 'connected', {ok: true});
  staffClients.add(res);

  const timer = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  res.on('close', () => {
    clearInterval(timer);
    staffClients.delete(res);
  });
}

export function subscribeTable(tableCode: string, res: Response): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  writeEvent(res, 'connected', {tableCode});

  const set = tableClients.get(tableCode) ?? new Set<Response>();
  set.add(res);
  tableClients.set(tableCode, set);

  const timer = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  res.on('close', () => {
    clearInterval(timer);
    set.delete(res);
    if (set.size === 0) {
      tableClients.delete(tableCode);
    }
  });
}

export function broadcastStaff(event: string, data: unknown): void {
  for (const res of staffClients) {
    writeEvent(res, event, data);
  }
}

export function broadcastTable(tableCode: string, event: string, data: unknown): void {
  const set = tableClients.get(tableCode);
  if (!set) return;
  for (const res of set) {
    writeEvent(res, event, data);
  }
}

export function broadcastAllTables(event: string, data: unknown): void {
  for (const set of tableClients.values()) {
    for (const res of set) {
      writeEvent(res, event, data);
    }
  }
}
