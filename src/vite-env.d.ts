/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  readonly VITE_TURNSTILE_SITE_KEY?: string
  readonly VITE_PAYMENT_RIP?: string
  readonly VITE_PAYMENT_CCP?: string
  readonly VITE_PAYMENT_HOLDER?: string
  readonly VITE_PAYMENT_WHATSAPP?: string
  readonly VITE_PAYMENT_TELEGRAM?: string
  readonly VITE_SOCIAL_FACEBOOK?: string
  readonly VITE_SOCIAL_X?: string
  readonly VITE_SOCIAL_LINKEDIN?: string
  readonly VITE_SOCIAL_INSTAGRAM?: string
  readonly VITE_SOCIAL_TELEGRAM?: string
  readonly VITE_SOCIAL_YOUTUBE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
