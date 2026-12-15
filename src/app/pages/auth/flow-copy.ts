import { ActivatedRoute } from '@angular/router';
import { Flow } from '../../services/auth-flow';

// Тексты общих шагов email и verify (docs/specs/auth.md, «Шаги email и verify: регистрация
// и сброс»). Заголовки и `<title>` задают маршруты; здесь — то, что видно внутри шага.
export interface FlowCopy {
  emailTitle: string;
  emailSubtitle: string;
  sendError: string;
  verifyTitle: string;
}

export const FLOW_COPY: Record<Flow, FlowCopy> = {
  register: {
    emailTitle: 'Create your account',
    emailSubtitle: "Enter your email and we'll send you a code",
    sendError: 'Failed to send verification code',
    verifyTitle: 'Verify your email',
  },
  reset: {
    emailTitle: 'Reset your password',
    emailSubtitle: 'Enter the email you used to sign up',
    sendError: 'Failed to send reset code',
    verifyTitle: 'Check your email',
  },
};

// Флоу шага задаёт маршрут (`data: { flow }`); без него компонент не знает, что показывать.
export function flowFromRoute(route: ActivatedRoute): Flow {
  const flow = route.snapshot.data['flow'];
  if (flow !== 'register' && flow !== 'reset') throw new Error('Route is missing data.flow');
  return flow;
}
