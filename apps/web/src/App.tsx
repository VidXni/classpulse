import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider }                           from './components/AuthProvider'
import { RequireAuth }                            from './components/RequireAuth'
import Login                                      from './pages/Login'
import Dashboard                                  from './pages/Dashboard'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          {/* Everything inside needs a signed-in user with a role */}
          <Route element={<RequireAuth />}>
            <Route path="/" element={<Dashboard />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}