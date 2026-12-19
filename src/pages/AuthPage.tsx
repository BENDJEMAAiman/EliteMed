import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { setRememberMe, supabase } from "../lib/supabase";
import { authErrorMessage, cleanText, normalizePhone, validateName, validatePassword, validatePhone } from "../lib/validation";
import { useAuth } from "../hooks/useAuth";
import { redeemAdminKey } from "../lib/admin";
import TurnstileField from "../components/auth/TurnstileField";
import { ArrowLeft } from "../components/ui/Icons";
import logo from "../assets/logo.png";
import resetImage from "../assets/reset_password.svg";
import "./AuthPage.css";
import { useT } from '../i18n/useT'
import AuthBackdrop from "../components/auth/AuthBackdrop";

type Page = "login" | "signup" | "forgot";

const PATHS: Record<Page, string> = {
  login: "/connexion",
  signup: "/inscription",
  forgot: "/mot-de-passe-oublie",
};

export default function AuthPage({ initialPage = "login" }: { initialPage?: Page }) {
  const t = useT()
  const { session } = useAuth();
  const location = useLocation();
  // Page d'origine mémorisée par ProtectedRoute (chemin interne uniquement)
  const requestedFrom = (location.state as { from?: string } | null)?.from;
  const redirectTo =
    requestedFrom && requestedFrom.startsWith("/") && !requestedFrom.startsWith("//")
      ? requestedFrom
      : "/";
  const [page, setPage] = useState<Page>(initialPage);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  // Clé administrateur facultative : la redirection attend sa vérification.
  const [showAdminKey, setShowAdminKey] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [holdRedirect, setHoldRedirect] = useState(false);

  async function applyAdminKey() {
    const result = await redeemAdminKey(adminKey);
    setAdminKey("");
    if (result === "granted") {
      // Rechargement complet : le rôle administrateur est relu proprement au démarrage.
      window.location.assign("/admin");
      return;
    }
    setError(result === "invalid" ? "Clé administrateur incorrecte. Vous êtes connecté avec un compte étudiant."
      : result === "rate_limited" ? "Trop d’essais de clé administrateur. Réessayez dans une heure. Vous êtes connecté avec un compte étudiant."
      : "La clé administrateur n’a pas pu être vérifiée. Vous êtes connecté avec un compte étudiant.");
  }

  // Un jeton Turnstile est à usage unique, même si la requête Auth échoue.
  function resetCaptcha() {
    setCaptchaToken("");
    setCaptchaAttempt(attempt => attempt + 1);
  }

  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
  const requiresCaptcha = Boolean(siteKey);
  const waitingForCaptcha = requiresCaptcha && !captchaToken;
  const captcha = siteKey && <TurnstileField key={captchaAttempt} siteKey={siteKey} onToken={setCaptchaToken} />;

  // Déjà connecté (ou connexion réussie) : retour à la page demandée, sinon l'accueil
  if (session && !holdRedirect) return <Navigate to={redirectTo} replace />;

  function changePage(newPage: Page) {
    resetCaptcha();
    setPage(newPage);
    setMessage("");
    setError("");
    // garde l'URL cohérente avec la vue affichée
    window.history.replaceState(null, "", PATHS[newPage]);
  }

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (waitingForCaptcha) return;
    resetCaptcha();
    setLoading(true);
    setError("");
    setMessage("");

    setRememberMe(remember);
    const withKey = showAdminKey && adminKey.trim() !== "";
    if (withKey) setHoldRedirect(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      options: { captchaToken: captchaToken || undefined },
    });

    // En cas de succès, onAuthStateChange met à jour la session
    // et <Navigate> redirige vers l'accueil.
    if (error) {
      setHoldRedirect(false);
      setError(authErrorMessage(error));
    } else {
      setMessage("Connexion réussie !");
      if (withKey) await applyAdminKey();
    }

    setLoading(false);
  }

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (waitingForCaptcha) return;
    setLoading(true);
    setError("");
    setMessage("");

    const invalid =
      validateName(fullName, "Le nom complet") ??
      validatePhone(phone, false) ??
      validatePassword(password, confirmPassword);
    if (invalid) {
      setError(invalid);
      setLoading(false);
      return;
    }

    resetCaptcha();
    setRememberMe(true);
    const withKey = showAdminKey && adminKey.trim() !== "";
    if (withKey) setHoldRedirect(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        captchaToken: captchaToken || undefined,
        emailRedirectTo: `${window.location.origin}/connexion`,
        data: {
          full_name: cleanText(fullName),
          phone: normalizePhone(phone) || undefined,
        },
      },
    });

    if (error) {
      setHoldRedirect(false);
      setError(authErrorMessage(error));
    } else if (data.session) {
      setMessage("Votre compte a été créé avec succès !");
      if (withKey) await applyAdminKey();
    } else {
      setHoldRedirect(false);
      setMessage(withKey
        ? "Compte créé. Confirmez votre e-mail, puis connectez-vous en saisissant de nouveau la clé administrateur."
        : "Compte créé. Vérifiez votre e-mail pour confirmer votre inscription.");
    }

    setLoading(false);
  }

  async function handleForgotPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (waitingForCaptcha) return;
    resetCaptcha();
    setLoading(true);
    setError("");
    setMessage("");

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      captchaToken: captchaToken || undefined,
      redirectTo: `${window.location.origin}/reinitialiser-mot-de-passe`,
    });

    // Même message que le compte existe ou non : on ne révèle pas les adresses inscrites.
    if (error && (error.status === 429 || error.code?.startsWith("captcha"))) {
      setError(authErrorMessage(error));
    } else {
      setMessage("Si un compte existe pour cette adresse, un lien de réinitialisation vient d’être envoyé.");
    }

    setLoading(false);
  }

  async function handleGoogleLogin() {
    setError("");
    setRememberMe(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });

    if (error) {
      setError(authErrorMessage(error));
    }
  }

  return (
    <div className="auth-page">
      <AuthBackdrop />
      <div className="auth-panel">
        <div className="auth-card">
          {page !== "forgot" && (
            <Link className="auth-home-link" to="/">
              <ArrowLeft size={16} />
              {t('Retour à l’accueil')}
            </Link>
          )}
          <Link to="/" aria-label={t('Accueil EliteMed')}>
            <img className="auth-logo" src={logo} alt={t('EliteMed')} />
          </Link>

          {page === "login" && (
            <>
              <h1>{t('Connexion à votre espace académique')}</h1>
              <p className="subtitle">
                {t('Accédez à vos modules, annales d’épreuves et ressources pédagogiques validées.')}
              </p>

              <form onSubmit={handleLogin}>
                <label>{t('Adresse e-mail *')}</label>
                <input
                  type="email"
                  placeholder={t('etudiant@etud.univ.fr')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  required
                />

                <label>{t('Mot de passe *')}</label>
                <div className="password-field">
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder={t('Mot de passe')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="show-password"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? t('Masquer') : t('Afficher')}
                  </button>
                </div>

                <div className="form-options">
                  <label className="remember">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                    />
                    {t('Rester connecté')}
                  </label>

                  <button
                    type="button"
                    className="text-button"
                    onClick={() => changePage("forgot")}
                  >
                    {t('Mot de passe oublié ?')}
                  </button>
                </div>

                <AdminKeyField open={showAdminKey} onOpen={() => setShowAdminKey(true)} value={adminKey} onChange={setAdminKey} />

                {captcha}
                <button className="primary-button" disabled={loading || waitingForCaptcha}>
                  {loading ? t('Connexion...') : t('Se connecter')}
                </button>
              </form>

              <div className="separator">{t('OU CONTINUER AVEC')}</div>

              <button
                className="google-button"
                type="button"
                onClick={handleGoogleLogin}
              >
                <span className="google-letter">G</span>
                {t('Continuer avec Google')}
              </button>

              <p className="bottom-text">
                {t("Vous n'avez pas encore de compte ?")}{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => changePage("signup")}
                >
                  {t('Créer un compte étudiant →')}
                </button>
              </p>
            </>
          )}

          {page === "signup" && (
            <>
              <h1>{t('Créez votre espace académique')}</h1>
              <p className="subtitle">
                {t('Rejoignez la plateforme et accédez à vos modules, annales d’épreuves et ressources pédagogiques validées.')}
              </p>

              <form onSubmit={handleSignup}>
                <label>{t('Nom complet *')}</label>
                <input
                  type="text"
                  placeholder={t('Votre nom complet')}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                  maxLength={120}
                  required
                />

                <label>{t('Adresse e-mail académique ou personnelle *')}</label>
                <input
                  type="email"
                  placeholder={t('etudiant@etud.univ.fr')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  required
                />

                <label htmlFor="signup-phone">{t('Numéro de téléphone (facultatif)')}</label>
                <input
                  id="signup-phone"
                  type="tel"
                  placeholder="+213"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  maxLength={20}
                />

                <label>{t('Mot de passe *')}</label>
                <input
                  type="password"
                  placeholder={t('Mot de passe')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />

                <label>{t('Confirmer le mot de passe *')}</label>
                <input
                  type="password"
                  placeholder={t('Confirmer le mot de passe')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                />

                <AdminKeyField open={showAdminKey} onOpen={() => setShowAdminKey(true)} value={adminKey} onChange={setAdminKey} />

                {captcha}
                <button className="primary-button" disabled={loading || waitingForCaptcha}>
                  {loading ? t('Création...') : t('Créer un compte')}
                </button>
              </form>

              <p className="bottom-text">
                {t("Vous avez déjà un compte ?")}{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => changePage("login")}
                >
                  {t('Connectez-vous')}
                </button>
              </p>
            </>
          )}

          {page === "forgot" && (
            <>
              <img
                className="reset-image"
                src={resetImage}
                alt={t('Réinitialisation du mot de passe')}
              />

              <h1>{t('Réinitialisation du mot de passe')}</h1>
              <p className="subtitle">
                {t('Entrez votre adresse e-mail pour recevoir un lien de réinitialisation.')}
              </p>

              <form onSubmit={handleForgotPassword}>
                <label>{t('Adresse e-mail *')}</label>
                <input
                  type="email"
                  placeholder={t('etudiant@etud.univ.fr')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  required
                />

                {captcha}
                <button className="primary-button" disabled={loading || waitingForCaptcha}>
                  {loading
                    ? "Envoi..."
                    : "Envoyer le lien de réinitialisation →"}
                </button>
              </form>

              <p className="bottom-text">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => changePage("login")}
                >
                  {t('← Retour à la page de connexion')}
                </button>
              </p>
            </>
          )}

          {message && <p className="success-message">{t(message)}</p>}
          {error && <p className="error-message">{t(error)}</p>}
          {session && holdRedirect && !loading && (
            <Link to={redirectTo} replace className="primary-button admin-key-continue">{t("Continuer")}</Link>
          )}
        </div>
      </div>

    </div>
  );
}

/** Champ facultatif, replié par défaut, pour la clé administrateur. */
function AdminKeyField({ open, onOpen, value, onChange }: {
  open: boolean; onOpen: () => void; value: string; onChange: (v: string) => void
}) {
  const t = useT()
  if (!open) {
    return (
      <button type="button" className="text-button admin-key-toggle" onClick={onOpen}>
        {t("J’ai une clé administrateur")}
      </button>
    )
  }
  return (
    <>
      <label htmlFor="admin-key">{t("Clé administrateur (facultatif)")}</label>
      <input id="admin-key" type="password" value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete="off" spellCheck={false} maxLength={200} placeholder={t("Laissez vide pour un compte étudiant")} />
    </>
  )
}
