import { createApplication, findCurrentApplication, saveSection } from './application.service.js';
import { toApplicantView } from './application.presenter.js';
import { SECTION_SCHEMAS, stripBlanks } from './application.validators.js';
import { validateBody } from '../../utils/validate.js';
import { failure } from '../../utils/api-response.js';

async function currentView(vendorId) {
  const application = await findCurrentApplication(vendorId);
  return application ? toApplicantView(application) : null;
}

export async function create(req, res) {
  const result = await createApplication({ vendor: req.auth.user, ip: req.ip });

  if (result.status === 'approved') {
    return res.status(409).json(failure('ALREADY_APPROVED', 'Your application has already been approved.'));
  }
  if (result.status === 'exists') {
    return res.status(409).json(failure('APPLICATION_EXISTS', 'You already have an application.'));
  }
  res.status(201).json({ success: true, data: { application: await currentView(req.auth.user._id) } });
}

export async function show(req, res) {
  res.status(200).json({ success: true, data: { application: await currentView(req.auth.user._id) } });
}

export function saveSectionHandler(section) {
  return async function save(req, res) {
    const data = validateBody(SECTION_SCHEMAS[section], stripBlanks(req.body), res);
    if (!data) return;

    const result = await saveSection(req.auth.user._id, section, data);

    if (result.status === 'no_application') {
      return res.status(404).json(failure('NO_APPLICATION', 'Start an application first.'));
    }
    if (result.status === 'not_editable') {
      return res
        .status(409)
        .json(failure('NOT_EDITABLE', 'This application cannot be changed right now.'));
    }
    if (result.status === 'invalid') {
      return res
        .status(400)
        .json(failure('VALIDATION_FAILED', 'Some fields need attention.', result.fields));
    }
    res.status(200).json({ success: true, data: { application: await currentView(req.auth.user._id) } });
  };
}