export interface ServedRequest { method?: string; url?: string; length: number }
export function serve(options?: { port?: number; base?: string; root?: string }): Promise<{ url: string; state: { down: boolean; root: string };
  requests: ServedRequest[]; close(): Promise<void> }>;
