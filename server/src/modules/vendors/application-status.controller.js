import { failure } from '../../utils/api-response.js';
import { toApplicantView } from './application.presenter.js';
import { findCurrentApplication } from './application.service.js';
import { getHistory, submitApplication, withdrawApplication } from './application-status.service.js';

async function currentView(vendorId) {
  const application = await findCurrentApplication(vendorId);
  return application ? toApplicantView(application) : null;
}

const noApplication = (res) =>
  res.status(404).json(failure('NO_APPLICATION', 'Start an application first.'));

export async function submit(req, res) {
  const result = await submitApplication({ vendor: req.auth.user, ip: req.ip });

  if (result.status === 'no_application') return noApplication(res);
  if (result.status === 'not_editable') {
    return res
      .status(409)
      .json(failure('NOT_EDITABLE', 'This application has already been submitted or cannot be changed.'));
  }
  if (result.status === 'not_ready') {
    return res.status(422).json({
      success: false,
      error: {
        code: 'APPLICATION_INCOMPLETE',
        message: 'Your application is not complete yet.',
        problems: result.problems,
      },
    });
  }
  res.status(200).json({ success: true, data: { application: await currentView(req.auth.user._id) } });
}

export async function withdraw(req, res) {
  const result = await withdrawApplication({ vendor: req.auth.user, ip: req.ip });

  if (result.status === 'no_application') return noApplication(res);
  if (result.status === 'cannot_withdraw') {
    return res
      .status(409)
      .json(
        failure(
          'CANNOT_WITHDRAW',
          'An agent has already been assigned, so this application can no longer be withdrawn here.'
        )
      );
  }
  res.status(200).json({ success: true, data: { application: await currentView(req.auth.user._id) } });
}

export async function history(req, res) {
  const entries = await getHistory(req.auth.user._id);
  if (!entries) return noApplication(res);
  res.status(200).json({ success: true, data: { history: entries } });
}