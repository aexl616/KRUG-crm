# КРУГ — общая CRM для двух ботов

Новый @stereokrug_bot и Mini App https://app9281398159.tgcloud.ai/ размещены в Telegram Serverless. Старый @krug_studio_bot остаётся доступен. Клиент идентифицируется одним Telegram ID, его последнее явное обращение к боту выбирает канал доставки. Общая очередь Supabase не дублирует уведомления. Vercel принимает подписанные запросы от обоих ботов.

Секреты Vercel production: TELEGRAM_CLOUD_BOT_TOKEN, TELEGRAM_CLOUD_MINI_APP_URL, TELEGRAM_CLOUD_WEBHOOK_URL, TG_SERVERLESS_BRIDGE_SECRET. Секрет моста хранится также в KV Telegram. Не сохранять токены в Git. Сначала миграция, затем совместимый backend, затем сборка node scripts/build-tgcloud.cjs и tgcloud push. Настроить новый бот операторской задачей configureRelay. При откате отключить relay, оставить backend совместимым с обоими ботами, вернуть выбранный клиентами канал через /start старого бота. Не удалять историю, очередь или базу.
