interface Props {
  title: string;
  srcdoc: string;
  /** Never add allow-same-origin: the artifact would reach the app and its API. */
  sandbox: '' | 'allow-scripts';
  className?: string;
}

export function ArtifactFrame({ title, srcdoc, sandbox, className = 'bg-white' }: Props) {
  return (
    <iframe
      title={title}
      srcDoc={srcdoc}
      sandbox={sandbox}
      referrerPolicy="no-referrer"
      className={`block h-full min-h-80 w-full border-0 ${className}`}
    />
  );
}
