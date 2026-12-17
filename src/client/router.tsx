import { Navigate, createBrowserRouter } from 'react-router';
import { RootLayout } from './routes/RootLayout';
import { HomePage } from './routes/home/HomePage';
import { RoomPage } from './routes/room/RoomPage';

// One folder per route under routes/, mirroring these paths.
export const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    children: [
      { index: true, Component: HomePage },
      { path: 'r/:code', Component: RoomPage },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
