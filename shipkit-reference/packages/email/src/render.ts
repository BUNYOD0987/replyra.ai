import { render } from '@react-email/render';
import { VerifyEmail } from './templates/verify-email';
import { ResetPassword } from './templates/reset-password';
import { WelcomeEmail } from './templates/welcome';

export const renderVerifyEmail = (props: {
  username: string;
  verificationUrl: string;
  verificationCode: string;
}) => {
  return render(VerifyEmail(props));
};

export const renderResetPassword = (props: {
  username: string;
  resetUrl: string;
}) => {
  return render(ResetPassword(props));
};

export const renderWelcomeEmail = (props: {
  username: string;
  loginUrl: string;
}) => {
  return render(WelcomeEmail(props));
};

// Export templates for direct use
export { VerifyEmail, ResetPassword, WelcomeEmail };
