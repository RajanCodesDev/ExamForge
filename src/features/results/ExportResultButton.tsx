import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from '@/lib/toast';
import { useServices } from '@/app/ServicesProvider';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/domain/errors';
import { exportTextFile } from '@/platform/fileExport';
import { useCurrentUser } from '@/stores/auth';

interface ExportResultButtonProps {
  attemptId: string;
  label?: string;
  variant?: 'default' | 'outline' | 'ghost' | 'secondary';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  className?: string;
}

/**
 * One shared export action for the result page and attempt history. It always asks the
 * service for the immutable snapshot and validates the payload before any file is written.
 */
export function ExportResultButton({
  attemptId,
  label = 'Export JSON',
  variant = 'outline',
  size = 'default',
  className,
}: ExportResultButtonProps) {
  const user = useCurrentUser();
  const { exam } = useServices();
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const exported = await exam.exportResult(
        user.id,
        attemptId,
        user,
        __APP_VERSION__,
      );
      const saved = await exportTextFile(exported.fileName, exported.json, {
        title: 'Save result JSON',
      });
      toast.success(
        saved.method === 'electron'
          ? `Result saved to ${saved.location}`
          : saved.method === 'share'
            ? 'Result prepared. Choose where to save it.'
            : 'Result download started',
      );
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={() => void handleExport()}
      disabled={exporting}
    >
      {exporting ? <Spinner /> : <Download />}
      {label}
    </Button>
  );
}
