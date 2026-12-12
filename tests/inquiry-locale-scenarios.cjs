const assert = require("node:assert/strict");

const cases = {
  ru: {
    labels: ["Форма запроса", "Имя", "Страна", "Интересующая модель", "Сообщение", "Запросить цену", "Бюджет (необязательно)", "Порт назначения (необязательно)"],
    phone: "Местный номер", country: "Германия", stock: "Уточнить наличие", draft: "Сообщите", menu: "Открыть меню", required: "Заполните это поле.", thanks: "Спасибо за ваш запрос!"
  },
  es: {
    labels: ["Formulario de consulta", "Nombre", "País", "Modelo de interés", "Mensaje", "Solicitar cotización", "Presupuesto (opcional)", "Puerto de destino (opcional)"],
    phone: "Número local", country: "Alemania", stock: "Consultar existencias", draft: "Indiquen", menu: "Abrir menú", required: "Complete este campo.", thanks: "Gracias por su consulta."
  }
};

async function verifyForm(page, lang) {
  const expected = cases[lang];
  const form = page.locator("form.inquiry-form");
  const label = name => form.locator(`label:has([name="${name}"]) > span`).first().textContent();
  assert.deepEqual(await Promise.all([
    page.locator(".inquiry-panel h3").textContent(), label("name"), label("country"),
    label("model"), label("message"), form.locator("button[type=submit]").textContent(),
    label("budget"), label("destinationPort")
  ]), expected.labels);
  assert.equal(await page.locator("html").getAttribute("lang"), lang);
  assert.equal(await page.locator(".contact-intro h2").textContent(), expected.stock);
  assert.equal(await page.locator(".menu-toggle").getAttribute("aria-label"), expected.menu);
  assert.ok((await form.locator("[name=phone_number]").getAttribute("placeholder")).startsWith(expected.phone));
  assert.ok((await form.locator("option[data-country=DE]").textContent()).startsWith(expected.country));
  assert.ok((await form.locator("textarea[name=message]").inputValue()).startsWith(expected.draft));
}

// Reopen in the same browser context to exercise the customer's saved language.
async function verifyFormLanguages(page, url) {
  for (const [lang, expected] of Object.entries(cases)) {
    await page.locator(".language-select").first().selectOption(lang, {force:true});
    await verifyForm(page, lang);
    await page.reload();
    await verifyForm(page, lang);
    const reopened = await page.context().newPage();
    try {
      await reopened.goto(url);
      await verifyForm(reopened, lang);
      const name = reopened.locator("form.inquiry-form [name=name]");
      assert.equal(await name.evaluate(el => { el.reportValidity(); return el.validationMessage; }), expected.required);
      await name.fill("QA");
      assert.equal(await name.evaluate(el => el.validationMessage), "");
      await reopened.goto(new URL("/thank-you.html", url).href);
      assert.equal(await reopened.locator("h1").textContent(), expected.thanks);
    } finally {
      await reopened.close();
    }
  }
  const message = page.locator("textarea[name=message]");
  await message.fill("Customer draft");
  const code = page.locator("select[name=calling_code]");
  await code.selectOption({label:"Alemania (+49)"});
  await page.locator(".language-select").first().selectOption("ru", {force:true});
  assert.equal(await message.inputValue(), "Customer draft");
  assert.equal(await code.inputValue(), "+49");
  await page.locator(".language-select").first().selectOption("en", {force:true});
  assert.equal(await page.locator(".inquiry-panel h3").textContent(), "Inquiry Form");
}

module.exports = {verifyFormLanguages};
