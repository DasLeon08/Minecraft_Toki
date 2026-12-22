import type { ComponentChildren } from 'preact';
import { PixelText } from './PixelText';

export function Button(props: { onClick?: () => void; disabled?: boolean; children: ComponentChildren; kind?: 'primary' | 'danger'; title?: string }) {
  const label = typeof props.children === 'string' ? <PixelText text={props.children} px={2} /> : props.children;
  return (
    <button class={`btn ${props.kind ?? ''}`} onClick={props.onClick} disabled={props.disabled} title={props.title}>
      {label}
    </button>
  );
}
