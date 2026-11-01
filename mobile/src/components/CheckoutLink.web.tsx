import { useColors } from '../context/ThemeContext';
import { checkoutUrl } from '../lib/payments';
import { foreground } from '../lib/theme';

export default function CheckoutLink({ url }: { url: string }) {
  const colors = useColors();
  return <a href={checkoutUrl(url)} target="_blank" rel="noopener noreferrer" style={{ display: 'block', textAlign: 'center', padding: 15, borderRadius: 10, backgroundColor: colors.primary, color: foreground(colors.primary), fontSize: 15, fontWeight: 700, textDecoration: 'none' }}>Open Xendit checkout</a>;
}
