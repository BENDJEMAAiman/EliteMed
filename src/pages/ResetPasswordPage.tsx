import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../hooks/useAuth";
import { authErrorMessage, validatePassword } from "../lib/validation";
import logo from "../assets/logo.png";
import "./AuthPage.css";
import { useT } from '../i18n/useT'
import AuthBackdrop from "../components/auth/AuthBackdrop";

const MIN_LENGTH = 8;

/**
 * Page d'arrivée du lien « mot de passe oublié ».
 * Supabase ouvre une session temporaire à partir du lien reçu par e-mail ;
 * l'étudiant choisit ici son nouveau mot de passe.
 */
export default function ResetPasswordPage() {
  const t = useT()
  const { session, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.title = "Nouveau mot de passe — EliteMed";
  }, []);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => navigate("/dashboard", { replace: true }), 1800);
    return () => window.clearTimeout(timer);
  }, [done, navigate]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const invalid = validatePassword(password, confirmPassword);
    if (invalid) {
      setError(invalid);
      return;
    }

    setSubmitting(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (updateError) {
      setError(authErrorMessage(updateError));
      return;
    }
    setDone(true);
  }

  const linkInvalid = !authLoading && !session && !done;

  return (
    <div className="auth-page">
      <AuthBackdrop />
      <div className="auth-panel">
        <div className="auth-card">
          <Link to="/" aria-label={t('Retour à l\'accueil')}>
            <img className="auth-logo" src={logo} alt={t('EliteMed')} />
          </Link>

          {authLoading ? (
            <p className="subtitle" role="status">
              {t('Vérification du lien…')}
            </p>
          ) : linkInvalid ? (
            <>
              <h1>{t('Lien invalide ou expiré')}</h1>
              <p className="subtitle">
                Ce lien de réinitialisation n&apos;est plus valable. Demandez-en un nouveau pour
                {t('continuer.')}
              </p>
              <p className="bottom-text">
                <Link to="/mot-de-passe-oublie" className="text-button">
                  {t('Demander un nouveau lien →')}
                </Link>
              </p>
            </>
          ) : done ? (
            <>
              <h1>{t('Mot de passe mis à jour')}</h1>
              <p className="success-message" role="status">
                {t('Votre nouveau mot de passe est enregistré. Redirection en cours…')}
              </p>
            </>
          ) : (
            <>
              <h1>{t('Choisissez un nouveau mot de passe')}</h1>
              <p className="subtitle">
                Saisissez un mot de passe d&apos;au moins {MIN_LENGTH} caractères, avec au moins une lettre et un chiffre.
              </p>

              <form onSubmit={handleSubmit}>
                <label htmlFor="new-password">{t('Nouveau mot de passe *')}</label>
                <div className="password-field">
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    placeholder={t('Nouveau mot de passe')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={MIN_LENGTH}
                    autoComplete="new-password"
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

                <label htmlFor="confirm-new-password">{t('Confirmer le mot de passe *')}</label>
                <input
                  id="confirm-new-password"
                  type={showPassword ? "text" : "password"}
                  placeholder={t('Confirmer le mot de passe')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={MIN_LENGTH}
                  autoComplete="new-password"
                  required
                />

                <button className="primary-button" disabled={submitting}>
                  {submitting ? t('Enregistrement...') : t('Enregistrer le mot de passe')}
                </button>
              </form>

              {error && <p className="error-message">{t(error)}</p>}
            </>
          )}
        </div>
      </div>

    </div>
  );
}
