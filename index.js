const { Telegraf, Markup } = require("telegraf");
const db = require("./db");

const bot = new Telegraf("8913981888:AAHWkw3BNK-E3PN-vpWZVH6ds-25YOmAZd8");

const waitingMeal = new Map();
const waitingProfile = new Map();

/* ================= MENU ================= */
function mainMenu() {
  return Markup.keyboard([
    ["🍽 Додати їжу", "📊 Сьогодні"],
    ["👤 Профіль", "📋 Plan"]
  ]).resize();
}

/* ================= START ================= */
bot.start((ctx) => {
  ctx.reply("Привіт! 🍽 Бот активний", mainMenu());
});

/* ================= ADD MEAL ================= */
bot.hears("🍽 Додати їжу", (ctx) => {
  waitingMeal.set(ctx.from.id, true);
  ctx.reply("Що ви їли?");
});

/* ================= PROFILE START ================= */
bot.hears("👤 Профіль", (ctx) => {
  waitingProfile.set(ctx.from.id, { step: 1, data: {} });
  ctx.reply("Введи вік:");
});

/* ================= TODAY ================= */
bot.hears("📊 Сьогодні", (ctx) => {
  const userId = ctx.from.id;

  db.all(
    `SELECT * FROM meals WHERE user_id = ?`,
    [userId],
    (err, rows) => {
      if (!rows.length) {
        return ctx.reply("Сьогодні немає записів 😕", mainMenu());
      }

      let text = "📊 Сьогодні:\n\n";
      let sum = 0;

      rows.forEach((m, i) => {
        text += `${i + 1}. ${m.raw_text}\n🕒 ${new Date(m.timestamp).toLocaleString()}\n\n`;
        sum += m.calories_estimated;
      });

      text += `🔥 Всього: ${sum} kcal`;

      ctx.reply(text, mainMenu());
    }
  );
});

/* ================= PLAN ================= */
bot.hears("📋 Plan", (ctx) => {
  const userId = ctx.from.id;

  db.get(
    `SELECT * FROM users WHERE telegram_id = ?`,
    [userId],
    (err, user) => {
      if (!user) return ctx.reply("Спочатку створіть профіль");

      if (!user.goal) return ctx.reply("Виберіть ціль у профілі");

      let adjustment = 0;
      if (user.goal === "lose") adjustment = -400;
      if (user.goal === "gain") adjustment = 300;

      const recommended = user.tdee + adjustment;

      const ideas = [
        "Омлет з овочами",
        "Курка з рисом",
        "Йогурт з ягодами",
        "Тости з авокадо",
        "Риба з овочами"
      ];

      const selected = ideas
        .sort(() => 0.5 - Math.random())
        .slice(0, 3)
        .join("\n");

      ctx.reply(
`📋 PLAN

🎯 Ціль: ${user.goal}
🔥 Норма: ${Math.round(recommended)} kcal

🍽 Ідеї:
${selected}

⚠️ Не є медичною порадою`
      );
    }
  );
});

/* ================= TEXT HANDLER ================= */
bot.on("text", (ctx, next) => {
  const text = ctx.message.text;
  const userId = ctx.from.id;

  /* ===== MEAL ===== */
  if (waitingMeal.get(userId)) {
    db.run(
      `INSERT INTO meals (user_id, raw_text, calories_estimated, timestamp)
       VALUES (?, ?, ?, ?)`,
      [userId, text, 0, new Date().toISOString()]
    );

    waitingMeal.delete(userId);
    return ctx.reply("Збережено ✅", mainMenu());
  }

  /* ===== PROFILE FLOW ===== */
  const profile = waitingProfile.get(userId);

  if (profile) {
    if (profile.step === 1) {
      profile.data.age = text;
      profile.step = 2;
      waitingProfile.set(userId, profile);
      return ctx.reply("Вага:");
    }

    if (profile.step === 2) {
      profile.data.weight = text;
      profile.step = 3;
      waitingProfile.set(userId, profile);
      return ctx.reply("Зріст:");
    }

    if (profile.step === 3) {
      profile.data.height = text;
      profile.step = 4;
      waitingProfile.set(userId, profile);
      return ctx.reply("Стать (male/female):");
    }

    if (profile.step === 4) {
      profile.data.sex = text;
      profile.step = 5;
      waitingProfile.set(userId, profile);
      return ctx.reply("Активність (1.2 / 1.55 / 1.9):");
    }

    if (profile.step === 5) {
      profile.data.activity = text;
      profile.step = 6;
      waitingProfile.set(userId, profile);
      return ctx.reply("Ціль: lose / maintain / gain");
    }

    if (profile.step === 6) {
      profile.data.goal = text;

      const { age, weight, height, sex, activity, goal } = profile.data;

      const bmr =
        10 * weight +
        6.25 * height -
        5 * age +
        (sex === "male" ? 5 : -161);

      const tdee = bmr * parseFloat(activity);

      let adjustment = 0;
      if (goal === "lose") adjustment = -400;
      if (goal === "gain") adjustment = 300;

      db.run(
        `INSERT OR REPLACE INTO users 
        (telegram_id, age, weight, height, sex, activity_level, bmr, tdee, goal)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, age, weight, height, sex, activity, bmr, tdee, goal]
      );

      waitingProfile.delete(userId);

      return ctx.reply(
        `Профіль збережено ✅\nTDEE: ${tdee.toFixed(1)}`,
        mainMenu()
      );
    }
  }

  next();
});

/* ================= LAUNCH ================= */
bot.launch();

console.log("Bot running...");