export interface Config {
  maxParallelSubCalls?: number
  maxSubCallsPerMinute?: number
  index?: { enabled?: boolean, sdkBytes?: number, pageChars?: number, hits?: number, pin?: string[] }
}
export type Reference = { id: string, description: string } & (
  { read: () => string } | { advisory: { name: string, text: string } }
)
export interface Report { reason: string, before?: number, after?: number, deferred?: number }
export declare const name: 'context-index'
export declare const FINDER: 'context_index'
export declare const inject: string[]
export declare function apply(ctx: object, config?: Config): void
export declare function createPlugin<Agent = unknown>(options?: {
  providers?: Array<(agent: Agent) => Iterable<Reference>>
  report?: (stats: Readonly<Report>) => void
}): { name: string, inject: string[], apply: typeof apply }
export declare function programHint(entry?: { name: string, parameters?: object }): string
