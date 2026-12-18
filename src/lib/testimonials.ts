import { supabase } from './supabase'

export interface Testimonial {
  id: string
  author_name: string
  author_role: string
  quote: string
  rating: number
  position: number
  is_published: boolean
}

const fields = 'id,author_name,author_role,quote,rating,position,is_published'

export async function fetchTestimonials() {
  const { data, error } = await supabase.from('testimonials').select(fields).order('position').order('created_at')
  return { data: (data ?? []) as Testimonial[], error }
}

export async function saveTestimonial(t: Omit<Testimonial, 'id'> & { id?: string }) {
  const row = {
    author_name: t.author_name.trim(), author_role: t.author_role.trim(), quote: t.quote.trim(),
    rating: t.rating, position: t.position, is_published: t.is_published,
  }
  return t.id
    ? supabase.from('testimonials').update(row).eq('id', t.id)
    : supabase.from('testimonials').insert(row)
}

export async function deleteTestimonial(id: string) {
  return supabase.from('testimonials').delete().eq('id', id)
}
