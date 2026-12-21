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
      // The map maker is its own chunk: most people never open it.
      { path: 'maker', lazy: () => import('./routes/maker/MapMakerPage').then((m) => ({ Component: m.MapMakerPage })) },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
