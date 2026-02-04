import {
	type AuthenticationCreds,
	BufferJSON,
	initAuthCreds,
	type SignalDataSet,
	type SignalDataTypeMap,
	type SignalKeyStore,
} from "@whiskeysockets/baileys";
import { Pool } from "pg";

const toDb = (data: unknown): string => JSON.stringify(data, BufferJSON.replacer);
const fromDb = <T>(data: T): T => JSON.parse(JSON.stringify(data), BufferJSON.reviver);

const defaultTableName = "public.baileys_auth";

const sanitizeIdentifier = (value: string): string => {
	if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value)) {
		throw new Error(`Invalid identifier: ${value}`);
	}
	return `"${value}"`;
};

const resolveTableName = (): string => {
	const tableName = process.env.AUTH_TABLE ?? defaultTableName;
	const [schema, table] = tableName.includes(".") ? tableName.split(".") : ["public", tableName];
	return `${sanitizeIdentifier(schema!)}.${sanitizeIdentifier(table!)}`;
};

const ensureSchema = async (pool: Pool, tableName: string): Promise<void> => {
	await pool.query(`CREATE TABLE IF NOT EXISTS ${tableName} (key TEXT PRIMARY KEY, value JSONB NOT NULL)`);
};

const getSslConfig = (databaseUrl: string): { rejectUnauthorized: boolean } | undefined => {
	const sslEnabled = process.env.DATABASE_SSL === "true" || databaseUrl.includes("sslmode=require") || databaseUrl.includes("ssl=true");

	return sslEnabled ? { rejectUnauthorized: false } : undefined;
};

export const usePostgresAuthState = async (databaseUrl: string) => {
	const pool = new Pool({
		connectionString: databaseUrl,
		ssl: getSslConfig(databaseUrl),
	});

	const tableName = resolveTableName();

	await ensureSchema(pool, tableName);

	const credsRow = await pool.query(`SELECT value FROM ${tableName} WHERE key = $1 LIMIT 1`, ["creds"]);

	const creds = credsRow.rowCount ? fromDb<AuthenticationCreds>(credsRow.rows[0].value) : initAuthCreds();

	const keys: SignalKeyStore = {
		get: async (type, ids) => {
			const result: { [id: string]: SignalDataTypeMap[typeof type] } = {};
			if (!ids.length) return result;

			const keyIds = ids.map(id => `keys:${type}:${id}`);
			const rows = await pool.query(`SELECT key, value FROM ${tableName} WHERE key = ANY($1)`, [keyIds]);

			for (const row of rows.rows) {
				const prefix = `keys:${type}:`;
				const id = String(row.key).startsWith(prefix) ? String(row.key).slice(prefix.length) : String(row.key);
				result[id] = fromDb(row.value) as SignalDataTypeMap[typeof type];
			}

			return result;
		},
		set: async data => {
			const entries = Object.entries(data) as [keyof SignalDataSet, SignalDataSet[keyof SignalDataSet]][];

			for (const [type, dataForType] of entries) {
				if (!dataForType) continue;

				const rows = Object.entries(dataForType);
				for (const [id, value] of rows) {
					const key = `keys:${String(type)}:${id}`;

					if (value === null || value === undefined) {
						await pool.query(`DELETE FROM ${tableName} WHERE key = $1`, [key]);
						continue;
					}

					await pool.query(
						`INSERT INTO ${tableName} (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
						[key, toDb(value)],
					);
				}
			}
		},
	};

	const state = { creds, keys };

	const saveCreds = async (): Promise<void> => {
		await pool.query(
			`INSERT INTO ${tableName} (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
			["creds", toDb(state.creds)],
		);
	};

	return { saveCreds, state };
};
