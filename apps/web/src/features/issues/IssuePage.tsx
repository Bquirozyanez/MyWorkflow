import { useNavigate, useParams } from 'react-router';
import { IssueDetail } from './IssueDetail';

export function IssuePage() {
  const { issueKey = '' } = useParams();
  const navigate = useNavigate();
  return (
    <div style={{ padding: '20px 24px 48px' }}>
      <IssueDetail issueKey={issueKey.toUpperCase()} mode="page" onClose={() => navigate(-1)} />
    </div>
  );
}
