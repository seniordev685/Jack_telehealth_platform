declare module 'pg' {
  export interface QueryResultRow {
    [column: string]: any
  }

  export interface QueryResult<R extends QueryResultRow = any> {
    rows: R[]
  }

  export class Pool {
    constructor(config: { connectionString: string })
    query<R extends QueryResultRow = any>(text: string, params?: any[]): Promise<QueryResult<R>>
    end(): Promise<void>
  }
}
