from types import SimpleNamespace as Obj
from unittest.mock import Mock
from zero_trial import build, install, REV, ZERO

html = build()
for case in ['paid','exists','changed','public','valid']:
    client=Mock()
    client.whoami.return_value=dict(name='owner',type='user',isPro=case=='paid')
    client.repo_exists.return_value=case=='exists'
    client.space_info.return_value=Obj(sha='changed' if case=='changed' else REV,private=case!='public')
    client.get_space_runtime.return_value=Obj(requested_hardware=ZERO,hardware=None)
    try:
        install(client,html)
        assert case=='valid'
    except RuntimeError:
        assert case!='valid'
    if case in ['paid','exists','changed']:client.duplicate_repo.assert_not_called()
    else:
        kw=client.duplicate_repo.call_args.kwargs
        assert kw['private'] and kw['space_hardware']==ZERO
    if case!='valid':client.upload_file.assert_not_called()
    else:assert client.upload_file.call_args.kwargs['path_in_repo']=='static/index.html'
print('PASS: simulated deployment only, personal Free account, new private Space, pinned revision, ZeroGPU')
