import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../hooks/useAuth";
import TurnstileField from "../components/auth/TurnstileField";
import { ArrowLeft } from "../components/ui/Icons";
import logo from "../assets/EliteMed_flat 3.svg";
import resetImage from "../assets/reset_password.svg";
import "./AuthPage.css";

type Page = "login" | "signup" | "forgot";

const PATHS: Record<Page, string> = {
  login: "/connexion",
  signup: "/inscription",
  forgot: "/mot-de-passe-oublie",
};

export default function AuthPage({ initialPage = "login" }: { initialPage?: Page }) {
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
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);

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
  if (session) return <Navigate to={redirectTo} replace />;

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

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken: captchaToken || undefined },
    });

    // En cas de succès, onAuthStateChange met à jour la session
    // et <Navigate> redirige vers l'accueil.
    if (error) {
      setError(error.message);
    } else {
      setMessage("Connexion réussie !");
    }

    setLoading(false);
  }

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (waitingForCaptcha) return;
    setLoading(true);
    setError("");
    setMessage("");

    if (password !== confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      setLoading(false);
      return;
    }

    resetCaptcha();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        captchaToken: captchaToken || undefined,
        data: {
          full_name: fullName,
          phone: phone.trim() || undefined,
        },
      },
    });

    if (error) {
      setError(error.message);
    } else if (data.session) {
      setMessage("Votre compte a été créé avec succès !");
    } else {
      setMessage(
        "Compte créé. Vérifiez votre e-mail pour confirmer votre inscription.",
      );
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

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      captchaToken: captchaToken || undefined,
      redirectTo: `${window.location.origin}/reinitialiser-mot-de-passe`,
    });

    if (error) {
      setError(error.message);
    } else {
      setMessage("Un lien de réinitialisation a été envoyé à votre e-mail.");
    }

    setLoading(false);
  }

  async function handleGoogleLogin() {
    setError("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });

    if (error) {
      setError(error.message);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="auth-card">
          {page !== "forgot" && (
            <Link className="auth-home-link" to="/">
              <ArrowLeft size={16} />
              Retour à l’accueil
            </Link>
          )}
          <Link to="/" aria-label="Accueil EliteMed">
            <img className="auth-logo" src={logo} alt="EliteMed" />
          </Link>

          {page === "login" && (
            <>
              <h1>Connexion à votre espace académique</h1>
              <p className="subtitle">
                Accédez à vos modules, annales d’épreuves et ressources
                pédagogiques validées.
              </p>

              <form onSubmit={handleLogin}>
                <label>Adresse e-mail *</label>
                <input
                  type="email"
                  placeholder="etudiant@etud.univ.fr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />

                <label>Mot de passe *</label>
                <div className="password-field">
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="Mot de passe"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="show-password"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? "Masquer" : "Afficher"}
                  </button>
                </div>

                <div className="form-options">
                  <label className="remember">
                    <input type="checkbox" />
                    Reste connecté
                  </label>

                  <button
                    type="button"
                    className="text-button"
                    onClick={() => changePage("forgot")}
                  >
                    Mot de passe oublié ?
                  </button>
                </div>

                {captcha}
                <button className="primary-button" disabled={loading || waitingForCaptcha}>
                  {loading ? "Connexion..." : "Se connecter"}
                </button>
              </form>

              <div className="separator">OU CONTINUER AVEC</div>

              <button
                className="google-button"
                type="button"
                onClick={handleGoogleLogin}
              >
                <span className="google-letter">G</span>
                Continuer avec Google
              </button>

              <p className="bottom-text">
                Vous n'avez pas encore de compte ?{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => changePage("signup")}
                >
                  Créer un compte étudiant →
                </button>
              </p>
            </>
          )}

          {page === "signup" && (
            <>
              <h1>Créez votre espace académique</h1>
              <p className="subtitle">
                Rejoignez la plateforme et accédez à vos modules, annales
                d’épreuves et ressources pédagogiques validées.
              </p>

              <form onSubmit={handleSignup}>
                <label>Nom complet *</label>
                <input
                  type="text"
                  placeholder="Votre nom complet"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />

                <label>Adresse e-mail académique ou personnelle *</label>
                <input
                  type="email"
                  placeholder="etudiant@etud.univ.fr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />

                <label htmlFor="signup-phone">Numéro de téléphone (facultatif)</label>
                <input
                  id="signup-phone"
                  type="tel"
                  placeholder="+213"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />

                <label>Mot de passe *</label>
                <input
                  type="password"
                  placeholder="Mot de passe"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />

                <label>Confirmer le mot de passe *</label>
                <input
                  type="password"
                  placeholder="Confirmer le mot de passe"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                />

                {captcha}
                <button className="primary-button" disabled={loading || waitingForCaptcha}>
                  {loading ? "Création..." : "Créer un compte"}
                </button>
              </form>

              <p className="bottom-text">
                Vous avez déjà un compte ?{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => changePage("login")}
                >
                  Connectez-vous
                </button>
              </p>
            </>
          )}

          {page === "forgot" && (
            <>
              <img
                className="reset-image"
                src={resetImage}
                alt="Réinitialisation du mot de passe"
              />

              <h1>Réinitialisation du mot de passe</h1>
              <p className="subtitle">
                Entrez votre adresse e-mail pour recevoir un lien de
                réinitialisation.
              </p>

              <form onSubmit={handleForgotPassword}>
                <label>Adresse e-mail *</label>
                <input
                  type="email"
                  placeholder="etudiant@etud.univ.fr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
                  ← Retour à la page de connexion
                </button>
              </p>
            </>
          )}

          {message && <p className="success-message">{message}</p>}
          {error && <p className="error-message">{error}</p>}
        </div>
      </div>

      <div className="auth-blue-panel" />
    </div>
  );
}
