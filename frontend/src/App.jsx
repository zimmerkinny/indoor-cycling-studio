import { Navigate, Route, Routes } from 'react-router-dom'
import AdminList from './pages/AdminList.jsx'
import TrainingEditor from './pages/TrainingEditor.jsx'
import Player from './pages/Player.jsx'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/admin" replace />} />
      <Route path="/admin" element={<AdminList />} />
      <Route path="/admin/:id" element={<TrainingEditor />} />
      <Route path="/play/:id" element={<Player />} />
    </Routes>
  )
}