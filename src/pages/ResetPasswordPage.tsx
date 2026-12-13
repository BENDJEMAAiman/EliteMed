import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../hooks/useAuth";
import logo from "../assets/EliteMed_flat 3.svg";
import "./AuthPage.css";

const MIN_LENGTH = 8;

/**
 * Page d'arrivée du lien « mot de passe oublié ».
 * Supabase ouvre une session temporaire à partir du lien reçu par e-mail ;
 * l'étudiant choisit ici son nouveau mot de passe.
 */
export default function ResetPasswordPage() {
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

    if (password.length < MIN_LENGTH) {
      setError(`Le mot de passe doit contenir au moins ${MIN_LENGTH} caractères.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }

    setSubmitting(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDone(true);
  }

  const linkInvalid = !authLoading && !session && !done;

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="auth-card">
          <Link to="/" aria-label="Retour à l'accueil">
            <img className="auth-logo" src={logo} alt="EliteMed" />
          </Link>

          {authLoading ? (
            <p className="subtitle" role="status">
              Vérification du lien…
            </p>
          ) : linkInvalid ? (
            <>
              <h1>Lien invalide ou expiré</h1>
              <p className="subtitle">
                Ce lien de réinitialisation n&apos;est plus valable. Demandez-en un nouveau pour
                continuer.
              </p>
              <p className="bottom-text">
                <Link to="/mot-de-passe-oublie" className="text-button">
                  Demander un nouveau lien →
                </Link>
              </p>
            </>
          ) : done ? (
            <>
              <h1>Mot de passe mis à jour</h1>
              <p className="success-message" role="status">
                Votre nouveau mot de passe est enregistré. Redirection en cours…
              </p>
            </>
          ) : (
            <>
              <h1>Choisissez un nouveau mot de passe</h1>
              <p className="subtitle">
                Saisissez un mot de passe d&apos;au moins {MIN_LENGTH} caractères.
              </p>

              <form onSubmit={handleSubmit}>
                <label htmlFor="new-password">Nouveau mot de passe *</label>
                <div className="password-field">
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Nouveau mot de passe"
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
                    {showPassword ? "Masquer" : "Afficher"}
                  </button>
                </div>

                <label htmlFor="confirm-new-password">Confirmer le mot de passe *</label>
                <input
                  id="confirm-new-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Confirmer le mot de passe"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={MIN_LENGTH}
                  autoComplete="new-password"
                  required
                />

                <button className="primary-button" disabled={submitting}>
                  {submitting ? "Enregistrement..." : "Enregistrer le mot de passe"}
                </button>
              </form>

              {error && <p className="error-message">{error}</p>}
            </>
          )}
        </div>
      </div>

      <div className="auth-blue-panel" />
    </div>
  );
}
