import {issuedList} from '../list';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>issuedList(request,true);
