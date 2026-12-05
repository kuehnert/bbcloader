import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import Layout from '@/components/Layout';
import { getToken } from '@/lib/api';
import Available from '@/pages/Available';
import Finished from '@/pages/Finished';
import Login from '@/pages/Login';
import Queue from '@/pages/Queue';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
});

const useLoggedIn = () => {
  const [loggedIn, setLoggedIn] = useState(() => !!getToken());
  useEffect(() => {
    const update = () => setLoggedIn(!!getToken());
    window.addEventListener('auth-change', update);
    return () => window.removeEventListener('auth-change', update);
  }, []);
  return loggedIn;
};

export default function App() {
  const loggedIn = useLoggedIn();

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {loggedIn ? (
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Queue />} />
              <Route path="available" element={<Available />} />
              <Route path="finished" element={<Finished />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        ) : (
          <Routes>
            <Route path="*" element={<Login />} />
          </Routes>
        )}
      </BrowserRouter>
      <Toaster
        position="bottom-right"
        toastOptions={{
          classNames: {
            toast: '!bg-panel !text-paper !ring-1 !ring-line !border-0 !font-sans !text-base',
            description: '!text-muted',
          },
        }}
      />
    </QueryClientProvider>
  );
}
