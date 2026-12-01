import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useParams, useSearchParams } from 'react-router-dom';
import CreateOrganisation from '../src/pages/dashboard/CreateOrganisation.jsx';
import { makeOrg, renderApp } from './utils.jsx';

vi.mock('../src/services/endpoints.js', () => ({
  orgApi: {
    create: vi.fn(),
    receivedInvitations: vi.fn().mockResolvedValue({ invitations: [] }),
    acceptReceivedInvitation: vi.fn(),
    rejectReceivedInvitation: vi.fn(),
  },
}));

import { orgApi } from '../src/services/endpoints.js';

function InvitationTarget() {
  const [params] = useSearchParams();
  return <div>Invitation token: {params.get('token')}</div>;
}

function OrganisationTarget() {
  const { orgId } = useParams();
  return <div>Opened organisation: {orgId}</div>;
}

function renderCreateOrganisation() {
  return renderApp(
    <Routes>
      <Route path="/app/new" element={<CreateOrganisation />} />
      <Route path="/app/:orgId" element={<OrganisationTarget />} />
      <Route path="/invitations/accept" element={<InvitationTarget />} />
    </Routes>,
    { route: '/app/new', org: { ...makeOrg(), orgs: [] } }
  );
}

describe('Create organisation page', () => {
  it('offers joining with an invitation link and opens the existing acceptance flow', async () => {
    renderCreateOrganisation();
    await userEvent.type(screen.getByLabelText('Invitation link or token'), 'http://localhost:5173/invitations/accept?token=invite-token');
    await userEvent.click(screen.getByRole('button', { name: 'Join organisation' }));
    expect(await screen.findByText('Invitation token: invite-token')).toBeInTheDocument();
  });

  it('accepts a pasted invitation token', async () => {
    renderCreateOrganisation();
    await userEvent.type(screen.getByLabelText('Invitation link or token'), 'invite-token');
    await userEvent.click(screen.getByRole('button', { name: 'Join organisation' }));
    expect(await screen.findByText('Invitation token: invite-token')).toBeInTheDocument();
  });

  it('requires an invitation link or token', async () => {
    renderCreateOrganisation();
    await userEvent.click(screen.getByRole('button', { name: 'Join organisation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter an invitation link or token');
  });

  it('shows pending organisation invitations and joins the selected organisation', async () => {
    orgApi.receivedInvitations.mockResolvedValueOnce({
      invitations: [{
        id: 'invite-1', organisation: 'Orchid Labs', role: 'member', invitedBy: 'Olivia Owner', expiresAt: '2026-12-07T00:00:00.000Z',
      }],
    });
    orgApi.acceptReceivedInvitation.mockResolvedValueOnce({ organisationId: 'org-7', name: 'Orchid Labs' });
    renderCreateOrganisation();
    expect(await screen.findByText('Orchid Labs')).toBeInTheDocument();
    expect(screen.getByText('Invited by Olivia Owner · member · Expires 7 Dec 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByText('Opened organisation: org-7')).toBeInTheDocument();
    expect(orgApi.acceptReceivedInvitation).toHaveBeenCalledWith('invite-1');
  });

  it('declines an invitation and refreshes the list', async () => {
    orgApi.receivedInvitations
      .mockResolvedValueOnce({ invitations: [{ id: 'invite-2', organisation: 'Maple Studio', role: 'member', invitedBy: 'Admin', expiresAt: '2026-12-07T00:00:00.000Z' }] })
      .mockResolvedValueOnce({ invitations: [] });
    orgApi.rejectReceivedInvitation.mockResolvedValueOnce({});
    renderCreateOrganisation();
    expect(await screen.findByText('Maple Studio')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('No pending invitations found for your account.')).toBeInTheDocument();
    expect(orgApi.rejectReceivedInvitation).toHaveBeenCalledWith('invite-2');
  });
});
