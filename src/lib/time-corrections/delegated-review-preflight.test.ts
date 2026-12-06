import {expect,it} from '@rstest/core';
import {parseDelegatedReviewPreflight} from './delegated';
it('keeps absent and unavailable preflight unknown while preserving an authoritative empty set',()=>{
 expect(parseDelegatedReviewPreflight(undefined,['loc-1'])).toBeUndefined();
 expect(parseDelegatedReviewPreflight({status:'unavailable'},['loc-1'])).toEqual({status:'unavailable'});
 expect(parseDelegatedReviewPreflight({status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:false,independentlyReviewableLocationIds:[],targetCanSelfRequest:false},['loc-1'])).toEqual({status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:false,independentlyReviewableLocationIds:[],targetCanSelfRequest:false});
});
it('rejects foreign, duplicate and incomplete preflight fields',()=>{
 for(const ids of [['foreign'],['loc-1','loc-1']])expect(()=>parseDelegatedReviewPreflight({status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:false,independentlyReviewableLocationIds:ids,targetCanSelfRequest:true},['loc-1'])).toThrow();
 expect(()=>parseDelegatedReviewPreflight({status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:false,independentlyReviewableLocationIds:[]},['loc-1'])).toThrow();
});

it('rejects unknown workspace availability and contradictory site qualification',()=>{
 expect(()=>parseDelegatedReviewPreflight({status:'ready',scope:'new_missing_entry',independentlyReviewableLocationIds:[],targetCanSelfRequest:false},[])).toThrow();
 expect(()=>parseDelegatedReviewPreflight({status:'ready',scope:'new_missing_entry',hasOtherReviewerInWorkspace:false,independentlyReviewableLocationIds:['loc-1'],targetCanSelfRequest:false},['loc-1'])).toThrow();
});
