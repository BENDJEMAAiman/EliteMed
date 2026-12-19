import { useEffect, useState } from 'react'
import { FACULTIES, type FacultyKey } from '../data/formations'
import { fetchPublishedCourse, isFreeNow, type CatalogCourse } from '../lib/courses'
import { supabase } from '../lib/supabase'

export function presentCourse(row: CatalogCourse, faculty: FacultyKey) {
  const editorial = FACULTIES[faculty].courses.find((course) => course.id === row.slug)
  const yearLabel = row.year_label || row.target_years.join(' · ')
  const yearNumbers = row.target_years.length
    ? row.target_years.flatMap((label) => label.match(/\d+/g) ?? []).map(Number)
    : (row.year_label?.match(/\d+/g) ?? []).map(Number)
  if (!row.target_years.length && yearNumbers.length === 2 && /[à–-]/i.test(yearLabel)) {
    const [first, last] = yearNumbers
    for (let year = first + 1; year < last && year <= FACULTIES[faculty].yearCount; year++) yearNumbers.push(year)
  }
  return {
    id: row.slug, title: row.title, text: row.description || editorial?.text || '',
    yearLabel, years: yearNumbers, level: editorial?.level, tags: editorial?.tags ?? [],
    featured: editorial?.featured, highlight: editorial?.highlight, price: row.price,
    free: isFreeNow(row),
  }
}

interface OutlineItem { id: string; title: string; kind: string; media_type: string; is_preview: boolean }

export function useResolvedCourse(facultyKey: string | undefined, courseId: string | undefined) {
  const faculty = facultyKey && Object.hasOwn(FACULTIES, facultyKey) ? FACULTIES[facultyKey as FacultyKey] : null
  const [result, setResult] = useState<{
    courseId: string; course: CatalogCourse | null; items: OutlineItem[]; error: string; outlineError: string
  } | null>(null)
  useEffect(() => {
    let active = true
    if (!faculty || !courseId) return
    fetchPublishedCourse(courseId).then(async ({ data, error }) => {
      if (!active) return
      if (!data || error) {
        setResult({ courseId, course: null, items: [], error: error?.message ?? '', outlineError: '' })
        return
      }
      const outline = await supabase.from('bundle_items').select('id,title,kind,media_type,is_preview')
        .eq('bundle_id', data.id).eq('is_published', true).order('position').order('id')
      if (active) setResult({ courseId, course: data, items: outline.data ?? [], error: '', outlineError: outline.error?.message ?? '' })
    })
    return () => { active = false }
  }, [faculty, courseId])

  const currentResult = result?.courseId === courseId ? result : null
  const catalogCourse = currentResult?.course ?? null
  const loading = Boolean(faculty && courseId && !currentResult)
  const error = currentResult?.error ?? ''
  if (!faculty || !catalogCourse || (catalogCourse.faculty !== faculty.key && !catalogCourse.target_faculties.includes(faculty.key))) {
    return { resolved: null, loading, error }
  }
  return {
    resolved: {
      faculty, course: presentCourse(catalogCourse, faculty.key), price: catalogCourse.price,
      bundleId: catalogCourse.id, accessDays: catalogCourse.access_days,
      freeUntil: isFreeNow(catalogCourse) ? catalogCourse.free_until ?? null : null,
      items: currentResult?.items ?? [], outlineError: currentResult?.outlineError ?? '',
    },
    loading, error,
  }
}
