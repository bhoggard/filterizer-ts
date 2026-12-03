import {SESSION_SECRET} from 'astro:env/server'
import {defineMiddleware} from 'astro:middleware'
import {SESSION_COOKIE, isProtectedAdminPath, verifySessionToken} from './lib/auth'

export const onRequest = defineMiddleware(async (context, next) => {
  const {pathname, search} = context.url
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/')

  if (isProtectedAdminPath(pathname)) {
    const token = context.cookies.get(SESSION_COOKIE)?.value
    if (!verifySessionToken(token, SESSION_SECRET)) {
      const nextPath = encodeURIComponent(pathname + search)
      return context.redirect(`/admin/login?next=${nextPath}`, 303)
    }
  }

  const response = await next()
  if (isAdmin) response.headers.set('Cache-Control', 'private, no-store')
  return response
})
