import { useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorPanel } from '@/components/ui/feedback';
import { Checkbox, Input, Label } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/domain/errors';
import type { AiKeyStatus, AiProviderConfig } from '@/domain/ai/types';
import { useAsync } from '@/hooks/useAsync';
import { detectRuntime } from '@/platform/runtime';
import { useCurrentUser } from '@/stores/auth';

interface AiProviderCardProps {
  onChanged?: () => void;
}

export function AiProviderCard({ onChanged }: AiProviderCardProps) {
  const user = useCurrentUser();
  const { ai } = useServices();
  const [refresh, setRefresh] = useState(0);
  const state = useAsync(async () => {
    const [config, status] = await Promise.all([ai.getProvider(), ai.keyStatus()]);
    return { config, status };
  }, [user.id, refresh]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="size-4" />
          AI exam generator (bring your own key)
        </CardTitle>
        <CardDescription>
          Connect an OpenAI-compatible provider to generate fresh papers, unit tests, subject
          tests, and practice targeting your weakest topics. The app sends only the form data and
          a hardened system prompt.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {state.state.status === 'loading' ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> Loading provider settingsâ€¦
          </div>
        ) : state.state.status === 'error' ? (
          <ErrorPanel message={state.state.message} onRetry={state.reload} />
        ) : (
          <AiProviderForm
            key={`${state.state.data.config.baseUrl}|${state.state.data.config.model}|${state.state.data.status.stored}`}
            initialConfig={state.state.data.config}
            initialStatus={state.state.data.status}
            onChanged={() => {
              setRefresh((value) => value + 1);
              onChanged?.();
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}

function AiProviderForm({
  initialConfig,
  initialStatus,
  onChanged,
}: {
  initialConfig: AiProviderConfig;
  initialStatus: AiKeyStatus;
  onChanged: () => void;
}) {
  const user = useCurrentUser();
  const { ai } = useServices();
  const [baseUrl, setBaseUrl] = useState(initialConfig.baseUrl);
  const [model, setModel] = useState(initialConfig.model);
  const [temperature, setTemperature] = useState(initialConfig.temperature);
  const [jsonMode, setJsonMode] = useState(initialConfig.jsonMode);
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [clearingKey, setClearingKey] = useState(false);

  async function saveProvider() {
    setSavingConfig(true);
    try {
      const saved = await ai.saveProvider(user.id, {
        baseUrl,
        model,
        temperature,
        jsonMode,
      });
      setBaseUrl(saved.baseUrl);
      setModel(saved.model);
      toast.success('AI provider settings saved');
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingConfig(false);
    }
  }

  async function saveKey() {
    if (!apiKey.trim()) {
      toast.error('Paste an API key first');
      return;
    }
    setSavingKey(true);
    try {
      await ai.saveKey(user.id, apiKey);
      setApiKey('');
      const next = await ai.keyStatus();
      setStatus(next);
      toast.success(
        next.secure
          ? 'API key saved with OS-backed encryption'
          : 'API key saved on this device',
      );
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingKey(false);
    }
  }

  async function clearKey() {
    setClearingKey(true);
    try {
      await ai.clearKey(user.id);
      const next = await ai.keyStatus();
      setStatus(next);
      toast.success('API key removed from this device');
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setClearingKey(false);
    }
  }

  const runtime = detectRuntime();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {status.stored ? (
          status.secure ? (
            <Badge variant="success">
              <ShieldCheck className="size-3.5" /> Key saved with OS encryption
            </Badge>
          ) : (
            <Badge variant="warning">
              <AlertTriangle className="size-3.5" /> Key saved on this device only
            </Badge>
          )
        ) : (
          <Badge variant="outline">
            <KeyRound className="size-3.5" /> No API key saved
          </Badge>
        )}
        <Badge variant="secondary">{runtime}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="ai-base-url">API base URL</Label>
          <Input
            id="ai-base-url"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://api.openai.com/v1"
            spellCheck={false}
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">
            OpenAI-compatible chat-completions endpoint. HTTPS is required; plain HTTP is allowed
            only for localhost model servers. The key is never written to the app database or a
            backup.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="ai-model">Model</Label>
          <Input
            id="ai-model"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="gpt-4o-mini"
            spellCheck={false}
            autoComplete="off"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="ai-temperature">Temperature</Label>
          <Input
            id="ai-temperature"
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            onChange={(event) => setTemperature(Number(event.target.value))}
          />
          <p className="text-xs text-muted-foreground">Lower values give more predictable papers.</p>
        </div>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <Checkbox
          checked={jsonMode}
          onChange={(event) => setJsonMode(event.target.checked)}
          className="mt-0.5"
        />
        <span>
          Request JSON mode
          <span className="block text-xs text-muted-foreground">
            Recommended for OpenAI, OpenRouter, Groq, and most compatible providers. Disable it if
            your provider rejects <code>response_format</code>.
          </span>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => void saveProvider()} disabled={savingConfig}>
          {savingConfig ? <Spinner /> : null}
          Save provider
        </Button>
      </div>

      <div className="space-y-2 rounded-lg border p-4">
        <Label htmlFor="ai-api-key">{status.stored ? 'Replace API key' : 'API key'}</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="ai-api-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={status.stored ? 'Paste a new key to replace the saved one' : 'sk-â€¦'}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex gap-2">
            <Button type="button" onClick={() => void saveKey()} disabled={savingKey}>
              {savingKey ? <Spinner /> : <KeyRound />}
              {status.stored ? 'Replace key' : 'Save key'}
            </Button>
            {status.stored ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="outline" disabled={clearingKey}>
                    {clearingKey ? <Spinner /> : <Trash2 />}
                    Remove
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove the saved API key?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Generation will stop working until you save a key again. Existing tests and
                      results are not affected.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep key</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void clearKey()}>
                      Remove key
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {status.secure
            ? 'Desktop builds encrypt the key with the operating system credential store. The key is never shown again after saving.'
            : 'Browser and Android builds keep the key in this browser profileâ€™s local storage. Use a scoped, revocable key and remove it on shared devices.'}
        </p>
      </div>
    </div>
  );
}
