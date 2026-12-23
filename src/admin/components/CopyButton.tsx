import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { copyText } from '@/lib/clipboard';

/** Copies a text and says so on the button itself. */
export const CopyButton: React.FC<{ text: string; children: string; variant?: 'primary' | 'secondary'; size?: 'sm' | 'md' }> = ({ text, children, variant = 'secondary', size = 'md' }) => {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        if (!(await copyText(text))) { toast.error('没有复制成功'); return; }
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };
    return <Button variant={variant} size={size} icon={copied ? <Check size={17} /> : <Copy size={17} />} onClick={copy}>{copied ? '已复制' : children}</Button>;
};
