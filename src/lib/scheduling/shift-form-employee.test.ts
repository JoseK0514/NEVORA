import {expect,it} from '@rstest/core';
import {shiftFormEmployees} from './shift-form-employee';
import type {Employee} from '../domain';
it('carries eligible places to the picker without exposing contact records',()=>{
 const people:Employee[]=[{id:'a',firstName:'Ana',lastName:'QA',role:'EMPLOYEE',active:true,primaryLocationId:'main',eligibleLocationIds:['main'],positionIds:[],phone:'private',email:'private@example.invalid'},
 {id:'b',firstName:'Ben',lastName:'QA',role:'EMPLOYEE',active:true,primaryLocationId:'west',eligibleLocationIds:['west'],positionIds:[],phone:'private'}];
 const choices=shiftFormEmployees(people);
 expect(choices.filter(person=>!('locationIds' in person)|| (person.locationIds as string[]).includes('main')).map(person=>person.id)).toEqual(['a']);
 expect(choices[0]).not.toHaveProperty('phone');expect(choices[0]).not.toHaveProperty('email');
});
