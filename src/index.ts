import type { Boom } from "@hapi/boom";
import makeWASocket, {
	DisconnectReason,
	fetchLatestBaileysVersion,
	generateForwardMessageContent,
	generateWAMessageFromContent,
	makeCacheableSignalKeyStore,
} from "@whiskeysockets/baileys";
import { pick } from "es-toolkit";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { usePostgresAuthState } from "./auth/postgresAuth";

if (!process.env.CHANNEL || !process.env.DATABASE_URL || !process.env.GROUPS) {
	console.error("Missing CHANNEL, GROUPS, or DATABASE_URL environment variables.");
	process.exit(1);
}

const channel = process.env.CHANNEL;
let channelId: string | undefined;

const groups = process.env.GROUPS!.split(",");
const groupIds = new Set<string>();

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

const start = async (): Promise<void> => {
	const [{ version }, { state, saveCreds }] = await Promise.all([
		fetchLatestBaileysVersion(),
		usePostgresAuthState(process.env.DATABASE_URL!),
	]);

	const sock = makeWASocket({
		auth: {
			creds: state.creds,
			keys: makeCacheableSignalKeyStore(state.keys, logger),
		},
		version,
	});

	sock.ev.on("creds.update", saveCreds);

	sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
		if (qr) {
			qrcode.generate(qr, { small: true });
		}

		if (connection === "close") {
			const { statusCode } = (lastDisconnect?.error as Boom)?.output ?? {};

			if (statusCode !== DisconnectReason.loggedOut) {
				try {
					await start();
				} catch (err) {
					logger.error(err, "reconnect failed");
				}

				return;
			}

			logger.error("Logged out. Delete auth folder and re-scan QR.");
		} else if (connection === "open") {
			try {
				await saveCreds();
				logger.info("Auth state saved to Postgres.");
			} catch (err) {
				logger.error({ err }, "Failed to save auth state to Postgres");
			}

			const groupList = Object.values(await sock.groupFetchAllParticipating()).map(group =>
				pick(group, ["id", "isCommunity", "isCommunityAnnounce", "subject"]),
			);

			for (const { id, subject, isCommunity, isCommunityAnnounce } of groupList) {
				if (isCommunity) {
					continue;
				}

				if (isCommunityAnnounce) {
					if (subject === channel) {
						channelId = id;
					}

					continue;
				}

				if (groups.includes(subject)) {
					groupIds.add(id);
				}
			}

			if (!channelId) {
				logger.error("Channel group not found. Make sure the CHANNEL env variable is set correctly.");
				process.exit(1);
			}
		}
	});

	sock.ev.on("messages.upsert", async ({ messages, type }) => {
		if (type !== "notify") {
			return;
		}

		for (const msg of messages) {
			if (!msg.message || msg.key.fromMe || !groupIds.has(msg.key.remoteJid as string)) {
				continue;
			}

			try {
				const forwarded = generateWAMessageFromContent(channelId!, generateForwardMessageContent(msg, true), {
					userJid: sock.user!.id,
				});

				if (forwarded.message) {
					await sock.relayMessage(channelId!, forwarded.message, {
						messageId: forwarded.key.id!,
					});
				}
			} catch (err) {
				logger.error({ err }, "forward failed");
			}
		}
	});
};

start().catch(err => {
	logger.error({ err }, "fatal error");
	process.exit(1);
});
