import './admin.css';
import { $ } from '../lib/dom.js';

const MESSAGES = {
  invalid: 'Passwort oder Code stimmt nicht. Jeder Code gilt nur einmal.',
  locked: 'Zu viele Versuche. Warte 15 Minuten und versuch es noch einmal.',
  'not-configured': 'Die Verwaltung ist noch nicht eingerichtet.',
};

const form = $('login');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  $('message').textContent = '';
  try {
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: $('password').value, code: $('code').value }),
    });
    if (response.ok) return location.assign('/admin/');
    const { error } = await response.json();
    $('message').textContent = MESSAGES[error] ?? 'Die Anmeldung hat nicht geklappt.';
  } catch {
    $('message').textContent = 'Keine Verbindung.';
  }
  $('code').value = '';
  $('code').focus();
  button.disabled = false;
});
