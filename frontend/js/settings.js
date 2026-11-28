import { requestEmailChange, confirmEmailChange, changePassword, getAuthProviders, getIdentities, logout, setAccessToken, startGoogleLink, updateCurrentUser } from './api.js';
import { describeApiError } from './errors.js';
import { getLang, languageFromAccount, setLang, t } from './i18n.js';
import { requireSession } from './session.js';
import { mountWorkspace, setWorkspaceUser } from './workspace.js';

const $ = (id) => document.getElementById(id);
let user;

function feedback(id, message, error = false) {
  const node = $(id);
  node.textContent = message;
  node.classList.toggle('is-error', error);
}

/** Disables a button while its request runs and marks it busy so the loading state is visible. */
function setBusy(button, busy, label) {
  button.disabled = busy;
  if (busy) button.setAttribute('aria-busy', 'true');
  else button.removeAttribute('aria-busy');
  button.textContent = label;
}

function clearPasswordForm() {
  $('password-form').reset();
  for (const button of document.querySelectorAll('[data-password-target]')) {
    const input = $(button.dataset.passwordTarget);
    input.type = 'password';
    button.textContent = t('settings.show');
    button.setAttribute('aria-label', t('settings.showField', { field: input.labels[0].textContent.toLowerCase() }));
  }
}

function renderUser(nextUser, populateForm = true) {
  user = nextUser;
  $('settings-name').textContent = user.displayName;
  $('settings-email').textContent = user.email;
  $('settings-avatar').textContent = user.displayName.trim().charAt(0).toLocaleUpperCase() || 'F';
  setWorkspaceUser(user);
  if (populateForm) {
    $('profile-name').value = user.displayName;
    $('profile-email').value = user.email;
  }
  const select = $('language-select');
  if (![...select.options].some((option) => option.value === user.preferredLanguage)) {
    select.add(new Option(user.preferredLanguage, user.preferredLanguage));
  }
  select.value = user.preferredLanguage;
  if (languageFromAccount(user.preferredLanguage) !== getLang()) {
    select.value = getLang() === 'uk' ? 'Ukrainian' : 'English';
  }
}

function bindPage() {
  $('edit-profile').addEventListener('click', () => {
    $('account-information').scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
    $('profile-name').focus({ preventScroll: true });
  });
  $('profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('profile-name').value.trim();
    const email = $('profile-email').value.trim();
    if (!name || name.length > 80 || !$('profile-email').checkValidity()) {
      feedback('profile-feedback', t('settings.needNameEmail'), true);
      return;
    }
    const button = $('save-profile');
    if (button.disabled) return;
    const changingEmail = email.toLowerCase() !== user.email.toLowerCase();
    if (changingEmail && !$('email-current-password').value) {
      feedback('profile-feedback', t('settings.needPwForEmail'), true);
      $('email-current-password').focus();
      return;
    }
    setBusy(button, true, t('settings.saving'));
    feedback('profile-feedback', '');
    try {
      if (changingEmail) {
        const currentPassword = $('email-current-password').value;
        await requestEmailChange({ email, currentPassword });
        $('email-current-password').value = '';
      }
      renderUser(await updateCurrentUser({ displayName: name }), true);
      feedback('profile-feedback', changingEmail ? t('settings.emailPending') : t('settings.saved'));
    } catch (error) {
      feedback('profile-feedback', describeApiError(error), true);
    } finally {
      setBusy(button, false, t('settings.save'));
    }
  });
  $('language-select').addEventListener('change', async () => {
    const select = $('language-select');
    const chosen = select.value; // renderUser() resets the select to the still-current language
    select.disabled = true;
    feedback('language-feedback', t('settings.saving'));
    try {
      const updated = await updateCurrentUser({ preferredLanguage: chosen });
      await setLang(languageFromAccount(updated.preferredLanguage) || 'en', { accountSaved: true });
      renderUser(updated, false);
      feedback('language-feedback', t('settings.langSaved'));
      window.location.reload();
    } catch (error) {
      select.value = user.preferredLanguage;
      feedback('language-feedback', describeApiError(error), true);
    } finally {
      select.disabled = false;
    }
  });
  $('password-toggle').addEventListener('click', () => {
    const opening = $('password-form').hidden;
    $('password-form').hidden = !opening;
    $('password-toggle').setAttribute('aria-expanded', String(opening));
    $('password-toggle').textContent = opening ? t('common.cancel') : t('settings.changePw');
    if (opening) $('current-password').focus();
    else {
      clearPasswordForm();
      feedback('password-feedback', '');
    }
  });
  for (const button of document.querySelectorAll('[data-password-target]')) {
    button.addEventListener('click', () => {
      const input = $(button.dataset.passwordTarget);
      const shown = input.type === 'password';
      input.type = shown ? 'text' : 'password';
      button.textContent = shown ? t('settings.hide') : t('settings.show');
      button.setAttribute(
        'aria-label',
        t(shown ? 'settings.hideField' : 'settings.showField', { field: input.labels[0].textContent.toLowerCase() }),
      );
    });
  }
  $('password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const currentPassword = $('current-password').value;
    const newPassword = $('new-password').value;
    if (newPassword.length < 8 || newPassword.length > 128 || !currentPassword) {
      feedback(
        'password-feedback',
        t('settings.pwRules'),
        true,
      );
      return;
    }
    if (newPassword !== $('confirm-password').value) {
      feedback('password-feedback', t('settings.pwMismatch'), true);
      return;
    }
    const button = $('save-password');
    if (button.disabled) return;
    setBusy(button, true, t('settings.updating'));
    feedback('password-feedback', '');
    try {
      await changePassword({ currentPassword, newPassword });
      clearPasswordForm();
      setAccessToken(null);
      window.alert(t('settings.pwDone'));
      window.location.assign('/login.html');
    } catch (error) {
      feedback('password-feedback', describeApiError(error), true);
    } finally {
      setBusy(button, false, t('reset.submit'));
    }
  });
  $('settings-logout').addEventListener('click', async () => {
    const button = $('settings-logout');
    if (button.disabled) return;
    setBusy(button, true, t('settings.loggingOut'));
    feedback('logout-feedback', '');
    try {
      await logout();
      setAccessToken(null);
      window.location.assign('/login.html');
    } catch (error) {
      feedback('logout-feedback', describeApiError(error), true);
      setBusy(button, false, t('auth.logout'));
    }
  });
}

/** Connecting Google needs the account password again; Google's consent page opens next. */
async function setupGoogle() {
  const params = new URLSearchParams(window.location.search);
  const outcome = params.get('google');
  const failure = params.get('googleError');
  if (outcome || failure) history.replaceState(null, '', window.location.pathname);
  try {
    if (!(await getAuthProviders())?.google) return;
    const { googleLinked } = await getIdentities();
    $('google-card').hidden = false;
    $('google-link-form').hidden = googleLinked;
    $('google-hint').hidden = googleLinked;
    if (googleLinked) feedback('google-feedback', t('settings.googleLinked'));
    if (outcome === 'linked') feedback('google-feedback', t('settings.googleLinkDone'));
    if (failure) {
      const key = `settings.googleErr.${failure}`;
      const message = t(key);
      feedback('google-feedback', message === key ? t('settings.googleErr.default') : message, true);
    }
  } catch {
    return; // Optional feature: the rest of the page keeps working.
  }
  $('google-link-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('google-link-button');
    if (button.disabled) return;
    const password = $('google-link-password').value;
    if (!password) {
      feedback('google-feedback', t('settings.googleNeedPassword'), true);
      $('google-link-password').focus();
      return;
    }
    setBusy(button, true, t('settings.googleLinkWorking'));
    feedback('google-feedback', '');
    try {
      const { url } = await startGoogleLink(password);
      $('google-link-password').value = '';
      window.location.assign(url);
    } catch (error) {
      feedback('google-feedback', describeApiError(error), true);
      setBusy(button, false, t('settings.googleLinkButton'));
    }
  });
}

async function main() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('email-change');
  if (token) {
    history.replaceState(null, '', window.location.pathname);
    try {
      await confirmEmailChange(token);
      setAccessToken(null);
      window.alert(t('settings.emailDone'));
      window.location.replace('/login.html');
      return;
    } catch (error) { window.alert(describeApiError(error)); }
  }
  mountWorkspace('settings');
  $('settings-retry').addEventListener('click', () => window.location.reload());
  try {
    const currentUser = await requireSession({ throwOnUnavailable: true });
    if (!currentUser) return;
    renderUser(currentUser);
    bindPage();
    $('settings-content').hidden = false;
    await setupGoogle();
  } catch (error) {
    $('settings-error-text').textContent = describeApiError(error);
    $('settings-error').hidden = false;
  }
}

main();
