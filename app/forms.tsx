'use client';

import {startTransition, useActionState, useState, type FormEvent, type ReactNode} from 'react';
import {useFormStatus} from 'react-dom';
import {login,mutate,setPassword,type ActionResult} from './actions';
import {roles,type Department,type Role} from '../lib/model';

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
export function SignIn({expired}:{expired:boolean}) {
  const [state,action] = useActionState(login,{});
  return <form className="stack" action={action}>
    {expired && <p className="feedback error" role="alert">Liên kết mời không hợp lệ hoặc đã hết hạn.</p>}
    <label>Email công việc<input name="email" type="email" autoComplete="username" required placeholder="ban@congty.vn"/></label>
    <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required placeholder="Nhập mật khẩu"/></label>
    <Submit>Đăng nhập</Submit><Feedback state={state}/>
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
export function RoleFields({departments,role='requester',department}:{departments:Department[];role?:Role;department?:string|null}) {
  const [selected,setSelected] = useState(role);
  return <>
    <label>Vai trò<select name="role" value={selected} onChange={event=>setSelected(event.target.value as Role)}>
      {Object.entries(roles).map(([key,label])=><option value={key} key={key}>{label}</option>)}
    </select></label>
    {(selected === 'manager' || selected === 'handler') && <DepartmentField departments={departments} selected={department}/>}
  </>;
}
export function DepartmentField({departments,selected}:{departments:Department[];selected?:string|null}) {
  return <label>Phòng ban<select name="department" defaultValue={selected ?? ''} required>
    <option value="" disabled>Chọn phòng ban</option>
    {departments.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select></label>;
}
