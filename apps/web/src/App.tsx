import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider }                           from './components/AuthProvider'
import { RequireAuth }                            from './components/RequireAuth'
import { AppLayout }                              from './components/AppLayout'
import Login                                      from './pages/Login'
import Dashboard                                  from './pages/Dashboard'
import ClassView                                  from './pages/ClassView'
import LinkWhatsApp                               from './pages/LinkWhatsApp'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path = "/login" element = {<Login />} />
          {/* Signed-in pages: RequireAuth checks, AppLayout draws the header */}
          <Route element = {<RequireAuth />}>
          <Route element = {<AppLayout />}>
          <Route path    = "/" element            = {<Dashboard />} />
          <Route path    = "/classes/:id" element = {<ClassView />} />
          <Route path    = "/whatsapp" element    = {<LinkWhatsApp />} />
            </Route>
          </Route>
          <Route path = "*" element = {<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}