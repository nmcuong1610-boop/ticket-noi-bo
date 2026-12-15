'use client';

import Link from 'next/link';
import {startTransition, useActionState, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {useFormStatus} from 'react-dom';
import {confirmPasswordReset,login,mutate,requestPasswordReset,setPassword,type ActionResult} from './actions';
import {postComment} from './ticket-comments';
import {roles,type Department,type Role} from '../lib/model';
import {TICKET_IMAGE_BYTES,TICKET_IMAGE_TYPES} from '../lib/ticket-images';

export function Feedback({state}:{state:ActionResult}) {
  if (state.error) return <p className="feedback error" role="alert">{state.error}</p>;
  if (state.success) return <p className="feedback success" role="status">{state.success}</p>;
  return null;
}
function Submit({children,variant='primary',saving=false}:{children:ReactNode;variant?:string;saving?:boolean}) {
  const {pending} = useFormStatus();
  return <button className={'button '+variant} disabled={pending || saving}>{pending || saving ? 'Đang lưu…' : children}</button>;
}
function preserveFields(dispatch:(form:FormData)=>void) {
  return (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(()=>dispatch(form));
  };
}
export function ActionForm({operation,id,label,children,variant,inline=false}:{operation:string;id?:number|string;label:string;children?:ReactNode;variant?:string;inline?:boolean}) {
  const [state,action,pending] = useActionState(mutate,{});
  return <form action={action} onSubmit={preserveFields(action)} className={inline?'inline-form':'stack'}>
    <input type="hidden" name="operation" value={operation}/>
    {id !== undefined && <input type="hidden" name="id" value={id}/>}
    {children}<Submit variant={variant} saving={pending}>{label}</Submit><Feedback state={state}/>
  </form>;
}
export function CommentForm({ticket}:{ticket:number}) {
  const formRef = useRef<HTMLFormElement>(null);
  const requestId = useRef<string|null>(null);
  const [state,action,pending] = useActionState(async (previous:ActionResult,input:FormData)=>{
    const result = await postComment(previous,input);
    if (result.success) {
      formRef.current?.reset();
      requestId.current = null;
    }
    return result;
  },{});
  return <form ref={formRef} action={action} className="stack" onSubmit={event=>{
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    requestId.current ??= crypto.randomUUID();
    data.set('request_id',requestId.current);
    startTransition(()=>action(data));
  }}>
    <input type="hidden" name="id" value={ticket}/>
    <fieldset className="comment-fields stack" disabled={pending}>
      <label>Bình luận<textarea name="body" rows={3} maxLength={4000} placeholder="Viết cập nhật hoặc câu hỏi về ticket"/></label>
      <label>Đính kèm ảnh (JPG, PNG, WebP · tối đa 3 MB)
        <input name="image" type="file" accept={Object.values(TICKET_IMAGE_TYPES).join(',')} onChange={event=>{
          const input = event.currentTarget;
          input.setCustomValidity((input.files?.[0]?.size ?? 0)>TICKET_IMAGE_BYTES ? 'Ảnh phải nhỏ hơn hoặc bằng 3 MB.' : '');
        }}/>
      </label>
      <Submit saving={pending}>Gửi trao đổi</Submit>
    </fieldset>
    <Feedback state={state}/>
  </form>;
}
export function SignIn({expired}:{expired:boolean}) {
  const [state,action] = useActionState(login,{});
  return <form className="stack" action={action}>
    {expired && <p className="feedback error" role="alert">Liên kết mời không hợp lệ hoặc đã hết hạn.</p>}
    <label>Email công việc<input name="email" type="email" autoComplete="username" required placeholder="ban@congty.vn"/></label>
    <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required placeholder="Nhập mật khẩu"/></label>
    <Link className="recovery-link" href="/quen-mat-khau">Quên mật khẩu?</Link>
    <Submit>Đăng nhập</Submit><Feedback state={state}/>
  </form>;
}
export function RecoveryForm({token}:{token?:string}) {
  const [state,action] = useActionState(token ? confirmPasswordReset : requestPasswordReset,{});
  return <form className="stack" action={action}>
    {token ? <input type="hidden" name="token_hash" value={token}/> :
      <label>Email công việc<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>}
    <Submit>{token?'Tiếp tục':'Gửi liên kết'}</Submit><Feedback state={state}/>
  </form>;
}
export function PasswordForm() {
  const [state,action] = useActionState(setPassword,{});
  return <form className="stack" action={action}>
    <label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={10} required/></label>
    <label>Nhập lại mật khẩu<input name="confirm" type="password" autoComplete="new-password" minLength={10} required/></label>
    <Submit>Lưu mật khẩu</Submit><Feedback state={state}/>
  </form>;
}
export function RoleFields({departments,role='employee',department}:{departments:Department[];role?:Role;department?:string|null}) {
  const [selected,setSelected] = useState(role);
  return <>
    <label>Vai trò<select name="role" value={selected} onChange={event=>setSelected(event.target.value as Role)}>
      {Object.entries(roles).map(([key,label])=><option value={key} key={key}>{label}</option>)}
    </select></label>
    {(selected === 'manager' || selected === 'employee') && <DepartmentField departments={departments} selected={department}/>}
  </>;
}
export function DepartmentField({departments,selected}:{departments:Department[];selected?:string|null}) {
  return <label>Phòng ban<select name="department" defaultValue={selected ?? ''} required>
    <option value="" disabled>Chọn phòng ban</option>
    {departments.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select></label>;
}
