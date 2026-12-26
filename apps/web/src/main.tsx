import './zodSetup.ts';
import '@fontsource-variable/inter/index.css';
import './theme.css';
import './base.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Route, Switch } from 'wouter';
import { AppProvider } from './data/app.tsx';
import { HeatPage } from './features/heat/HeatPage.tsx';
import { HistoryPage } from './features/history/HistoryPage.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { ModelPage } from './features/model/ModelPage.tsx';
import { SettingsPage } from './features/settings/SettingsPage.tsx';
import { SystemPage } from './features/system/SystemPage.tsx';
import { Shell } from './shell/Shell.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <AppProvider>
        <Shell>
          <Switch>
            <Route path="/system" component={SystemPage} />
            <Route path="/history" component={HistoryPage} />
            <Route path="/heat" component={HeatPage} />
            <Route path="/model" component={ModelPage} />
            <Route path="/settings" component={SettingsPage} />
            <Route component={HomePage} />
          </Switch>
        </Shell>
      </AppProvider>
    </QueryClientProvider>
  </StrictMode>,
);
