import { api } from "../lib/api";
import { $, errorMessage } from "../lib/dom";

const form = $<HTMLFormElement>("#login-form");
const error = $("#login-error");
const button = $<HTMLButtonElement>("button[type=submit]", form);

api("/auth/me").then(() => (location.href = "/index.html")).catch(() => undefined);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(form);
  error.hidden = true;
  button.disabled = true;
  try {
    await api("/auth/login", "POST", {
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
      otp: String(data.get("otp") ?? ""),
    });
    location.href = "/index.html";
  } catch (err) {
    error.textContent = errorMessage(err);
    error.hidden = false;
    $<HTMLInputElement>("#otp").value = "";
  } finally {
    button.disabled = false;
  }
});
