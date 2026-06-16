import { z } from 'zod'
import type { DatabaseSchema, TableInterface } from 'asasvirtuais/interface'

export function memInterface<Schema extends DatabaseSchema>(
    schema: Schema,
    options?: {
        generateId?: () => string
    }
): TableInterface<z.infer<Schema[keyof Schema]['readable']>, z.infer<Schema[keyof Schema]['writable']>> {

    const store = new Map<string, Map<string, any>>()

    for (const tableName of Object.keys(schema)) {
        store.set(tableName, new Map())
    }

    const getTableStore = (table: string) => {
        let tableStore = store.get(table)
        if (!tableStore) {
            tableStore = new Map()
            store.set(table, tableStore)
        }
        return tableStore
    }

    const defaultGenerateId = () => {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID()
        }
        return Math.random().toString(36).substring(2, 15)
    }

    const generateId = options?.generateId || defaultGenerateId

    type GenericReadable = z.infer<Schema[keyof Schema]['readable']>
    type GenericWritable = z.infer<Schema[keyof Schema]['writable']>

    const methods = {
        async find({ table, id }) {
            if (!table) throw new Error('Table name must be provided.')
            const record = getTableStore(table).get(id)
            if (!record) throw new Error(`Record with id ${id} not found in ${table}`)
            return record as GenericReadable
        },

        async list({ table, query }) {
            if (!table) throw new Error('Table name must be provided.')
            const { $limit, $skip, $sort, ...filters } = query ?? {}

            let results = Array.from(getTableStore(table).values())

            if (Object.keys(filters).length > 0) {
                results = results.filter(item => {
                    return Object.entries(filters).every(([key, value]) => {
                        const itemValue = item[key]
                        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
                            return Object.entries(value).every(([op, opValue]) => {
                                switch (op) {
                                    case '$ne': return itemValue !== opValue
                                    case '$in': return Array.isArray(opValue) && opValue.includes(itemValue)
                                    case '$nin': return Array.isArray(opValue) && !opValue.includes(itemValue)
                                    case '$lt': return itemValue < (opValue as any)
                                    case '$lte': return itemValue <= (opValue as any)
                                    case '$gt': return itemValue > (opValue as any)
                                    case '$gte': return itemValue >= (opValue as any)
                                    default: return true
                                }
                            })
                        } else {
                            return itemValue === value
                        }
                    })
                })
            }

            if ($sort) {
                const sortKey = Object.keys($sort)[0]
                const direction = $sort[sortKey] === -1 ? -1 : 1
                results.sort((a, b) => {
                    const valA = a[sortKey]
                    const valB = b[sortKey]
                    if (valA === valB) return 0
                    if (valA < valB) return -1 * direction
                    return 1 * direction
                })
            }

            if ($skip) {
                results = results.slice($skip)
            }
            if ($limit) {
                results = results.slice(0, $limit)
            }

            return results as GenericReadable[]
        },

        async create({ table, data }) {
            if (!table) throw new Error('Table name must be provided.')
            const id = (data as any).id || generateId()
            const record = { ...data, id }
            getTableStore(table).set(id, record)
            return record as GenericReadable
        },

        async update({ table, id, data }) {
            if (!table) throw new Error('Table name must be provided.')
            const tableStore = getTableStore(table)
            const record = tableStore.get(id)
            if (!record) {
                throw new Error(`Record with id ${id} not found in ${table}, cannot update.`)
            }
            const updatedRecord = { ...record, ...data, id }
            tableStore.set(id, updatedRecord)
            return updatedRecord as GenericReadable
        },

        async remove({ table, id }) {
            if (!table) throw new Error('Table name must be provided.')
            const tableStore = getTableStore(table)
            const record = tableStore.get(id)
            if (!record) {
                throw new Error(`Record with id ${id} not found in ${table}, cannot remove.`)
            }
            tableStore.delete(id)
            return record as GenericReadable
        },
    } as TableInterface<GenericReadable, GenericWritable>

    return methods
}

export default memInterface
