function whatsappUsernameUrl(value) {
  const handle = String(value || "").trim().replace(/^@/, "");
  if (!/^(?=[a-z0-9._]*[a-z])[a-z0-9._]{3,35}$/i.test(handle)) return "";
  return "https://wa.me/" + handle;
}

module.exports = { whatsappUsernameUrl };
