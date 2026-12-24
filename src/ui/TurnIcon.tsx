import type { TurnKind } from '../domain/turn';
import { Icon } from './Icon';

const LOOK: Record<TurnKind, ['turn' | 'up' | 'uturn' | 'roundabout', string]> = {
  left: ['turn', ''], right: ['turn', '-scale-x-100'], 'slight-left': ['up', '-rotate-45'], 'slight-right': ['up', 'rotate-45'], uturn: ['uturn', ''], roundabout: ['roundabout', ''],
};
export function TurnIcon({ kind, className }: { kind: TurnKind; className: string }) {
  const [name, turn] = LOOK[kind];
  return <Icon name={name} className={`${className} ${turn}`} />;
}
